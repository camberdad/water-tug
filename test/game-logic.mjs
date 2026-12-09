// Plain-node tests of the fishing game logic (no GPU): bites, the catch fight, inventory, save.
import { readFileSync, existsSync } from 'node:fs';
import { FISH, FISH_IDS, fishValue, fishLengthCm, TIERS, TIER_IDS, TROPHY_VALUE, cutPrice, fishPrice } from '../src/game/FishTable.js';
import { habitatAt, pickSpecies, rollWeight, biteDelay, tierChances, TIER_ODDS } from '../src/game/Bites.js';
import { CatchMinigame } from '../src/game/CatchMinigame.js';
import { GameState } from '../src/game/GameState.js';
import { gearStats, defaultUpgrades, UPGRADES, FUEL_PRICE, REPAIR_PRICE, fuelBurn, isBoatTrack, CATEGORIES } from '../src/game/Gear.js';
import { BOATS, berthX, TUG_TIERS, tugOf, tugHandling, applyBoat, tierName } from '../src/game/BoatCatalog.js';
import { RANKS, rankOf, tugLock, tugsOpenedAt, refitsOpenedAt, refitLock, carryRep } from '../src/game/tug/Career.js';
import { rollNetItem, PROTECTED, TRAWL_IDS, protectedLeft, followRope, NET_DRAG, TOW_MAX } from '../src/game/Trawl.js';
import { dangerZoneAt, DANGER_ZONES } from '../src/game/DangerZones.js';
import { BoatController } from '../src/player/BoatController.js';
import { BoatModel } from '../src/world/BoatModel.js';
import { TerrainData } from '../src/world/TerrainData.js';
import { placeWrecks, rollLoot, breathe, WRECK_PLAN, LOOT, MAP_MUL } from '../src/game/Diving.js';
import { Vector3, Group } from '../src/engine/index.js';
import { hullOutline, placeOutline, hullContact } from '../src/game/tug/HullContact.js';
import { Hull2D, TowlineModel, lineSag, contact } from '../src/game/tug/TowPhysics.js';
import { VESSEL_TYPES, VESSEL_IDS, TOWLINE } from '../src/game/tug/VesselTypes.js';
import { DOCK_ZONES, HAUL_BERTHS, LONG_BERTHS, FAR_BERTHS, dolphinsOf, zoneCheck, alignError, jobPay, jobRep, makeOffers, makeJob, rng as jobRng, STILL_SPEED, CATCH_SPEED, MIN_DOABLE, groundAt, seaDist, lanesInto, SEA_ROUTES, SEA_LANES, JOB_KINDS, SALVAGE_BAND, RESCUE_BANDS, GRADE_RATE, failCost, jobTime, towSpeed } from '../src/game/tug/Jobs.js';
import { HARBOUR } from '../src/game/DangerZones.js';
import { weatherAt, spellKind, WEATHER, WEATHER_KEYS, SPELL_S, spectrumChanged, SharedWeather } from '../src/game/Weather.js';
import { Leaderboard, sanitize, oneRunPerPlayer, snapshotOf, LEADERBOARD_CONFIG, rowId } from '../src/game/HighScores.js';
import { AUDIO_GROUPS, AUDIO_BUSES, AUDIO_DEFAULTS, AUDIO_KEY, loadAudioSettings, saveAudioSettings, applyAudio, readAudio } from '../src/audio/AudioSettings.js';
import { SoundScape } from '../src/audio/SoundScape.js';
import { readCaps, looksMobile, resolveMode, DeviceMode, MODE_KEY } from '../src/core/DeviceMode.js';
import { PROFILES, profileFor, outputDpr } from '../src/core/GraphicsProfile.js';
import { stickKeys, promptAction, buttonLabels } from '../src/ui/TouchControls.js';
import { fullscreenSupport } from '../src/core/Fullscreen.js';
import { cappedSize, shrinkRGBA } from '../src/engine/gpu/GPU.js';
import { LoadPlan, STAGES, TYPICAL, LOAD_TIMES_KEY } from '../src/core/LoadPlan.js';

let fails = 0;
const ok = ( c, msg ) => {

	if ( ! c ) { fails ++; console.log( 'FAIL', msg ); } else console.log( 'ok  ', msg );

};
let seed = 12345;
const rng = () => ( ( seed = ( seed * 1664525 + 1013904223 ) >>> 0 ) / 4294967296 );

// ---- habitats and species
const spots = {
	sand: { depth: 0, reefDist: 200, pierDist: 200 },
	shallows: { depth: 1.5, reefDist: 200, pierDist: 80 },
	pier: { depth: 4, reefDist: 150, pierDist: 1 },
	reef: { depth: 5, reefDist: - 10, pierDist: 150 },
	deep: { depth: 40, reefDist: 300, pierDist: 400 },
};
for ( const [ name, s ] of Object.entries( spots ) ) {

	const h = habitatAt( s );
	const counts = {};
	for ( let i = 0; i < 2000; i ++ ) {

		const id = pickSpecies( h, 12, rng );
		if ( id ) counts[ id ] = ( counts[ id ] || 0 ) + 1;

	}

	const top = Object.entries( counts ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] ).slice( 0, 5 ).map( ( [ k, v ] ) => `${ k } ${ ( v / 20 ).toFixed( 0 ) }%` ).join( ', ' );
	console.log( `     ${ name }: delay ~${ biteDelay( h, 12, () => 0.5 ).toFixed( 1 ) } s; ${ top || 'nothing' }` );

}
ok( pickSpecies( habitatAt( spots.sand ), 12, rng ) === null, 'nothing bites on dry sand' );
ok( biteDelay( habitatAt( spots.sand ), 12, rng ) === Infinity, 'no bite delay on sand' );
{

	let deepOnly = 0;
	for ( let i = 0; i < 500; i ++ ) if ( FISH[ pickSpecies( habitatAt( spots.deep ), 12, rng ) ].habitat.deep ) deepOnly ++;
	ok( deepOnly === 500, 'deep water gives offshore species only' );
	let reefFish = 0;
	for ( let i = 0; i < 500; i ++ ) if ( FISH[ pickSpecies( habitatAt( spots.reef ), 12, rng ) ].habitat.reef ) reefFish ++;
	ok( reefFish > 300, `the reef gives mostly reef fish (${ reefFish / 5 }%)` );

}
{

	let tarponNight = 0, tarponDay = 0;
	for ( let i = 0; i < 4000; i ++ ) {

		if ( pickSpecies( habitatAt( spots.pier ), 22, rng ) === 'tarpon' ) tarponNight ++;
		if ( pickSpecies( habitatAt( spots.pier ), 12, rng ) === 'tarpon' ) tarponDay ++;

	}

	ok( tarponNight > tarponDay * 2, `tarpon bite at night (${ tarponNight } vs ${ tarponDay } by day)` );

}
for ( const id of FISH_IDS ) {

	// (the trawl-only species draw from their own stream: the seeded one stays as the fight tests expect)
	const w = rollWeight( id, FISH[ id ].trawl ? Math.random : rng );
	if ( w < FISH[ id ].kg[ 0 ] || w > FISH[ id ].kg[ 1 ] ) ok( false, `weight in range for ${ id }` );

}
ok( fishValue( 'redSnapper', 5 ) > fishValue( 'redSnapper', 2 ), 'bigger fish is worth more' );

// ---- the fight: three players
const policies = {
	careful: ( g ) => g.tension < 0.68 && g.surge < 0.6,
	mash: () => true,
	idle: () => false,
};
const fight = ( species, kg, policy, lineKg = 7, reelSpeed = 1.1 ) => {

	const g = new CatchMinigame( { species, kg, lineKg, reelSpeed, distance: 18, rng } );
	let st = 'fighting';
	for ( let i = 0; i < 60 * 180 && st === 'fighting'; i ++ ) st = g.update( 1 / 60, policy( g ) );
	return { st, t: g.time };

};
const table = {};
for ( const [ species, kg ] of [ [ 'grunt', 0.8 ], [ 'yellowtail', 1.2 ], [ 'jack', 6 ], [ 'redSnapper', 5 ], [ 'tuna', 6 ], [ 'tuna', 13 ], [ 'tarpon', 35 ] ] ) {

	for ( const p of Object.keys( policies ) ) {

		const r = fight( species, kg, policies[ p ] );
		table[ `${ species }/${ p }` ] = r;
		console.log( `     ${ species } ${ kg } kg, ${ p }: ${ r.st } after ${ r.t.toFixed( 1 ) } s` );

	}

}
ok( table[ 'grunt/careful' ].st === 'caught' && table[ 'yellowtail/careful' ].st === 'caught', 'careful reeling lands small fish' );
ok( table[ 'jack/careful' ].st === 'caught', 'careful reeling lands a 6 kg jack on the starter line' );
ok( table[ 'tuna/mash' ].st === 'snapped' && table[ 'tarpon/mash' ].st === 'snapped', 'holding reel on a big fish snaps the line' );
ok( table[ 'tuna/careful' ].st !== 'caught' && fight( 'tuna', 13, policies.careful, 26, 1.6 ).st === 'caught', 'a 13 kg tuna needs the 30 lb line' );
ok( [ 'escaped' ].includes( table[ 'grunt/idle' ].st ), 'never reeling loses the fish' );
ok( fight( 'tarpon', 35, policies.careful ).st !== 'caught', 'a 35 kg tarpon beats the starter line' );
ok( fight( 'tarpon', 35, policies.careful, 50, 2.2 ).st === 'caught', 'the top line and reel land it' );

// ---- inventory, wallet, save round trip
const mem = new Map();
const storage = { getItem: ( k ) => mem.get( k ) ?? null, setItem: ( k, v ) => mem.set( k, v ) };
const s = new GameState( storage );
ok( s.stats.holdKg === 30, 'cooler holds 30 kg' );
const a = s.addFish( 'grunt', 0.84, 9.5 );
const b = s.addFish( 'yellowtail', 1.31, 10 );
ok( a && b && s.inventory.length === 2, 'fish go into the cooler' );
const p1 = s.addFish( 'permit', 14 );
ok( p1 && s.addFish( 'permit', 14.5 ) === null && s.log.permit.count === 2, 'a cheap fish too big for the hold is logged but not kept' );
const tro = s.addFish( 'tarpon', 40, 22 );
ok( tro && s.lastCatch.onDeck && tro.value >= TROPHY_VALUE, 'a trophy that does not fit is strapped on deck' );
s.release( p1.id );
s.release( tro.id );
const value = s.holdValue;
const sale = s.sell( [ a.id ] );
ok( sale.count === 1 && s.money === a.value && s.inventory.length === 1, 'selling one fish pays for it' );
s.upgrades.hold = 1;
const s2 = new GameState( storage );
s.save();
ok( s2.load() && s2.money === s.money && s2.inventory.length === 1 && s2.log.grunt.bestKg === 0.84 && s2.stats.holdKg === 70, 'save / load round trip' );
ok( s2.addFish( 'grunt', 0.5 ).id > b.id, 'ids keep counting after a load' );
// ---- lengths and the catch card's record logic
{

	let sane = true;
	for ( const id of FISH_IDS ) {

		const f = FISH[ id ];
		const lo = fishLengthCm( id, f.kg[ 0 ] ), hi = fishLengthCm( id, f.kg[ 1 ] );
		const maxCm = f.tier === 'giant' ? 1700 : 450;
		if ( ! ( lo > 5 && hi < maxCm && hi > lo && typeof f.sci === 'string' ) ) sane = false;

	}

	ok( sane, 'every species has a scientific name and a plausible, increasing length (5–450 cm, giants to 17 m)' );
	ok( Math.abs( fishLengthCm( 'mahi', 10 ) - 108 ) < 3 && Math.abs( fishLengthCm( 'grunt', 0.84 ) - 36 ) < 2, 'length-weight: a 10 kg mahi ~108 cm, a 0.84 kg grunt ~36 cm' );
	const m = new Map();
	const st = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: ( k, v ) => m.set( k, v ) } );
	const c1 = st.addFish( 'jack', 3.2 ), i1 = st.lastCatch;
	ok( c1 && i1.newSpecies && ! i1.record && c1.cm === i1.cm && i1.cm > 50, 'first of a species: new species, not a record, length stored' );
	st.addFish( 'jack', 2.1 );
	const i2 = st.lastCatch;
	ok( ! i2.newSpecies && ! i2.record && i2.prevBestKg === 3.2 && st.log.jack.bestKg === 3.2, 'a smaller one: no record, best unchanged' );
	st.addFish( 'jack', 4.05 );
	const i3 = st.lastCatch;
	ok( i3.record && i3.prevBestKg === 3.2 && i3.prevBestCm === i1.cm && st.log.jack.bestKg === 4.05 && st.log.jack.bestCm === i3.cm, 'a bigger one: new record, previous best reported, log updated' );
	st.addFish( 'permit', 14 );
	st.addFish( 'permit', 14.5 );
	ok( st.lastCatch.kept === false && ! st.lastCatch.newSpecies && st.log.permit.count === 2, 'a fish that does not fit: logged, card says released' );
	// a save from before lengths: inventory and log get lengths on load
	const old = { v: 1, money: 5, inventory: [ { id: 1, species: 'grunt', kg: 0.84, value: 6, caughtAt: 9 } ], log: { grunt: { count: 1, bestKg: 0.84 } }, upgrades: {}, fuel: null, nextId: 2 };
	const st2 = new GameState( { getItem: () => JSON.stringify( old ), setItem: () => {} } );
	ok( st2.load() && st2.inventory[ 0 ].cm === 36 && st2.log.grunt.bestCm === 36, 'old saves load with lengths filled in' );

}
ok( new GameState( { getItem: () => { throw new Error( 'blocked' ); }, setItem: () => { throw new Error( 'blocked' ); } } ).load() === false, 'blocked storage does not throw' );
ok( s.spend( 1e9 ) === false, 'cannot spend more than you have' );
ok( Object.keys( defaultUpgrades() ).length === Object.keys( UPGRADES ).length && gearStats( defaultUpgrades() ).finder === false, 'gear stats' );
{

	const m = new Map();
	const st = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: ( k, v ) => m.set( k, v ) } );
	st.money = 100;
	ok( st.buy( 'reel' ) && st.upgrades.reel === 1 && st.money === 10 && st.stats.reelSpeed === 1.6, 'buying the reel upgrade' );
	ok( st.buy( 'reel' ) === null && st.upgrades.reel === 1, 'cannot buy what you cannot afford' );
	ok( st.fuelL === 120 && st.burn( 30 ) === 90 && st.refuelCost() === 30 * FUEL_PRICE, 'fuel burns and costs to refill (Water Tug: a 120 L tank)' );
	st.money = 13 * FUEL_PRICE;
	ok( st.refuel() === 13 && st.money === 0 && Math.abs( st.fuelL - 103 ) < 1e-6, 'refuel stops when the money runs out' );
	ok( FUEL_PRICE >= 10, 'diesel is dear' );
	st.money = UPGRADES.fuel.levels[ 1 ].cost + UPGRADES.fishFinder.levels[ 1 ].cost;
	ok( st.buy( 'fuel' ) && st.fuelL === 240, 'a new tank comes full' );
	ok( st.buy( 'fishFinder' ) && st.stats.finder === true && st.buy( 'fishFinder' ) === null, 'fish finder: one level' );

}
// ---- Water Wars: hull, repairs and armour survive a save
{

	const m = new Map();
	const st = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: ( k, v ) => m.set( k, v ) } );
	ok( st.hullHP === 100 && st.damage( 30 ) === 70 && st.repairCost() === 30 * REPAIR_PRICE && REPAIR_PRICE === 25, 'hull damage and repair cost ($25 a point)' );
	st.money = 20 * REPAIR_PRICE + 10;
	ok( st.repair() === 20 && st.money === 10 && st.hullHP === 90, 'repairs stop when the money runs out' );
	st.money = UPGRADES.armor.levels[ 1 ].cost;
	ok( st.buy( 'armor' ) && st.stats.hullHP === 160 && st.hullHP === 150, 'new armour adds its points to a damaged hull' );
	st.heal( 1000 );
	ok( st.hull === null && st.hullHP === 160, 'healing past full clears the damage' );
	st.save();
	const st2 = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: () => {} } );
	ok( st2.load() && st2.upgrades.armor === 1 && st2.hullHP === 160, 'the hull and its armour round-trip through the save' );
	ok( ! Object.keys( UPGRADES ).some( ( k ) => [ 'gun', 'cooling', 'targeting', 'cannon', 'harpoon', 'locker', 'salvage' ].includes( k ) ) && ! CATEGORIES.some( ( c ) => c.id === 'weapons' ), 'Water Tug: no weapons, harpoon or plunder gear in the shop' );
	ok( ! ( 'wanted' in st2 ) && ! ( 'shells' in st2 ) && ! ( 'pirate' in st2 ) && ! /wanted|shells|pirate/.test( m.get( 'watertug.save.v1' ) ), 'Water Tug: no wanted level, shells or pirate record in the save' );
	ok( Object.values( UPGRADES ).every( ( t ) => CATEGORIES.some( ( c ) => c.id === t.cat ) && t.levels[ 0 ].cost === 0 ), 'every upgrade track has a shop tab and a free first level' );

}
// ---- Water Wars: bought boats and the danger waters
{

	const m = new Map();
	const st = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: ( k, v ) => m.set( k, v ) } );
	st.money = 1000;
	ok( st.buyBoat( 'trawler' ) === null && st.boat === 'lobster' && st.money === 1000, 'boats cost real money' );
	st.money = BOATS.trawler.price + 5;
	ok( st.buyBoat( 'trawler' ) === null && st.boat === 'lobster', 'Water Tug: and the rank for her (a Heavy Azimuth needs a Skipper)' );
	st.career.rep = RANKS[ tugOf( 'trawler' ).rank ].rep;
	ok( st.buyBoat( 'trawler' ) && st.boat === 'trawler' && st.money === 5 && st.boats.includes( 'trawler' ), 'buying a boat puts it in use' );
	ok( st.stats.hullHP === Math.round( 100 * BOATS.trawler.hullMul ) && st.stats.holdKg === 30 + BOATS.trawler.holdKg, 'boat stats multiply the upgrades' );
	ok( st.buyBoat( 'trawler' ) === null, 'cannot buy a boat twice' );
	ok( st.useBoat( 'lobster' ) && st.boat === 'lobster' && st.useBoat( 'ship' ) === false, 'switch between owned boats only' );
	st.useBoat( 'trawler' );
	const st2 = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: () => {} } );
	ok( st2.load() && st2.boat === 'trawler' && st2.boats.length === 2, 'owned boats survive a save' );
	ok( Object.values( BOATS ).every( ( b ) => b.price === 0 || b.price >= 20000 ), 'new boats are big purchases' );
	ok( BOATS.workboat && BOATS.oldboat && BOATS.wavecutter && BOATS.superyacht && Object.keys( BOATS ).length === 8, 'eight boats: the workboat and the old launch (1.9), the WaveCutter (1.10), the superyacht (1.13)' );
	ok( BOATS.superyacht.price === 2500000 && BOATS.superyacht.sealed && BOATS.superyacht.length === 40 && Object.values( BOATS ).every( ( b ) => b.price <= BOATS.superyacht.price ), 'the superyacht: $2,500,000, 40 m, the dearest boat, its model sealed' );
	ok( BOATS.wavecutter.price === 800000 && Object.values( BOATS ).every( ( b ) => b.speedMul <= BOATS.wavecutter.speedMul ), 'the WaveCutter costs $800,000 and is the fastest boat' );
	ok( [ 'workboat', 'oldboat' ].every( ( id ) => BOATS[ id ].model === id && BOATS[ id ].length > 8 && BOATS[ id ].hitHalf ), 'the new boats are fitted models' );
	ok( dangerZoneAt( 55, 0 ) === null && dangerZoneAt( 64.5, 36.5 ) === null && dangerZoneAt( 40, 20 ) === null, 'danger zones: the harbour is safe' );
	ok( DANGER_ZONES.length === 3 && DANGER_ZONES.every( ( t ) => dangerZoneAt( 40 + ( t.r0 + t.r1 ) / 2, 20 ) === t ), 'three danger tiers, outward from the harbour' );
	ok( dangerZoneAt( 40, 20 + 500 ).tier === 1 && dangerZoneAt( 40, 20 + 1000 ).tier === 2 && dangerZoneAt( 40, 20 + 2000 ).tier === 3, 'the tiers get harder further out' );
	ok( DANGER_ZONES[ 0 ].fishMul < DANGER_ZONES[ 2 ].fishMul && DANGER_ZONES[ 0 ].loot < DANGER_ZONES[ 2 ].loot && DANGER_ZONES[ 0 ].aggro < DANGER_ZONES[ 2 ].aggro, 'harder tiers pay better and bite sooner' );

}
// ---- Water Wars: 30+ species, $75 - $80,000 by rarity
{

	ok( FISH_IDS.length >= 30, `at least 30 species (${ FISH_IDS.length })` );
	let inBand = true;
	for ( const id of FISH_IDS ) {

		const f = FISH[ id ], T = TIERS[ f.tier ];
		if ( ! T || f.value[ 0 ] < T.min || f.value[ 1 ] > T.max || f.value[ 0 ] >= f.value[ 1 ] ) inBand = false;

	}

	ok( inBand, 'every species sits in its tier\'s value band' );
	ok( fishValue( 'silverside', 0.02 ) === 105 && fishValue( 'marlin', 200 ) === 7295, 'values run from $105 to $7,295 (Water Tug: a twentieth over $100)' );
	ok( fishPrice( 60 ) === 60 && fishPrice( 100 ) === 100 && fishPrice( 1000 ) === 145 && fishPrice( 144000 ) === 7295, 'Water Tug: fish to $100 keep their price, the rest a twentieth over it' );
	ok( cutPrice( 800 ) === 800 && cutPrice( 1000 ) === 1000 && cutPrice( 1200 ) === 1000 && cutPrice( 10000 ) === 6000 && cutPrice( 240000 ) === 144000, 'fish over $1,000 sell for 40% less, never under $1,000 (before the Water Tug cut)' );
	ok( TROPHY_VALUE === TIERS.rare.min, 'the trophy line follows the rare band' );
	ok( TIER_IDS.every( ( t ) => FISH_IDS.some( ( id ) => FISH[ id ].tier === t ) ), 'every tier has fish' );
	let over60 = 0, rare = 0;
	const N = 20000, h = habitatAt( spots.pier );
	for ( let i = 0; i < N; i ++ ) {

		const id = pickSpecies( h, 12, rng );
		if ( fishValue( id, rollWeight( id, rng ) ) > TIERS.legendary.min ) over60 ++;
		if ( [ 'rare', 'epic', 'legendary' ].includes( FISH[ id ].tier ) ) rare ++;

	}

	ok( rare / N > 0.18 && rare / N < 0.33, `rare-or-better fish: about a quarter of bites, not a third (${ ( rare / N * 100 ).toFixed( 1 ) }%)` );
	ok( over60 / N > 0.005 && over60 / N < 0.04, `legendary-priced fish turn up now and then (${ ( over60 / N * 100 ).toFixed( 2 ) }%)` );
	const d = tierChances( habitatAt( spots.deep ), { danger: true } ), c = tierChances( habitatAt( spots.pier ) );
	ok( d.legendary > c.legendary && d.legendary < 0.06, 'deep and danger water tilt the odds, within reason' );
	// 1.7.1: the danger tier sets the odds of the valuable fish, the harbour lowest and the Deadwater highest
	const byTier = [ 0, 1, 2, 3 ].map( ( t ) => tierChances( habitatAt( spots.deep ), { tier: t } ) );
	ok( byTier.every( ( c, i ) => i === 0 || ( c.rare > byTier[ i - 1 ].rare && c.epic > byTier[ i - 1 ].epic && c.legendary > byTier[ i - 1 ].legendary ) ), 'rare, epic and legendary fish get likelier tier by tier' );
	ok( byTier[ 3 ].legendary > byTier[ 1 ].legendary * 2 && byTier[ 3 ].legendary < 0.08 && byTier[ 0 ].legendary < c.legendary, 'the Deadwater brings far more legendaries than coastal waters, within reason' );
	ok( TIER_ODDS.length === 4, 'odds for the harbour and the three tiers' );

}
// ---- Water Wars 1.4: more tiers and new upgrade tracks
{

	const longer = [ 'line', 'reel', 'rod', 'armor', 'engine', 'hold', 'fuel', 'pumps' ];
	ok( longer.every( ( k ) => UPGRADES[ k ].levels.length >= 6 ), 'every main track goes to at least 6 levels' );
	ok( [ 'bait', 'chum' ].every( ( k ) => UPGRADES[ k ] && UPGRADES[ k ].levels[ 0 ].cost === 0 ), 'new tracks: bait, chum' );
	ok( Object.values( UPGRADES ).every( ( t ) => t.levels.every( ( l, i ) => i === 0 || l.cost > t.levels[ i - 1 ].cost ) ), 'every track gets dearer level by level' );
	const base = tierChances( habitatAt( spots.deep ) ), lucky = tierChances( habitatAt( spots.deep ), { luck: 2 } );
	ok( lucky.legendary > base.legendary * 1.6 && lucky.rare > base.rare && lucky.common < base.common, 'better bait brings rarer fish' );
	const g = gearStats( { ...defaultUpgrades(), bait: 4, chum: 3 } );
	ok( g.luck === 2 && g.biteMul === 0.5, 'the new tracks feed the stats' );

}
// ---- Water Wars 1.5: giant fish
{

	const giants = FISH_IDS.filter( ( id ) => FISH[ id ].tier === 'giant' );
	ok( giants.length >= 4 && giants.every( ( id ) => FISH[ id ].value[ 0 ] > TIERS.legendary.max && FISH[ id ].giantL ), 'four or more giant species, dearer than any legendary' );
	ok( giants.every( ( id ) => Math.abs( fishLengthCm( id, FISH[ id ].kg[ 1 ] ) / 100 - FISH[ id ].giantL[ 1 ] ) < 0.3 ), 'giant weights match their lengths' );
	let rodGiant = 0;
	for ( const spot of Object.values( spots ) ) for ( let i = 0; i < 3000; i ++ ) {

		const id = pickSpecies( habitatAt( spot ), 12, rng, { danger: true, luck: 2 } );
		if ( id && FISH[ id ].tier === 'giant' ) rodGiant ++;

	}

	ok( rodGiant === 0, 'giants never bite on a rod' );
	const m = new Map();
	const st = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: ( k, v ) => m.set( k, v ) } );
	const big = st.addFish( 'leviathan', 20000 );
	ok( big && st.lastCatch.onDeck && st.sell().total === big.value && big.value >= TIERS.giant.min, 'a landed giant sells like any other fish' );

}
// ---- Water Wars 1.13: the licensed superyacht ships only sealed, and the game can open it
{

	const fsm = await import( 'node:fs' );
	const { openSealedModel } = await import( '../src/game/ModelKey.js' );
	const dir = new URL( '../public/models/boats/', import.meta.url );
	ok( ! fsm.existsSync( new URL( 'superyacht.bin', dir ) ) && ! fsm.existsSync( new URL( 'superyacht.json', dir ) ), 'no plain copy of the superyacht is published' );
	const sealed = fsm.readFileSync( new URL( 'superyacht.dat', dir ) );
	const { meta, bin } = await openSealedModel( sealed.buffer.slice( sealed.byteOffset, sealed.byteOffset + sealed.byteLength ) );
	ok( meta.vertexCount > 1000 && bin.byteLength === meta.vertexCount * 20 + meta.indexCount * 4, 'the sealed superyacht opens with the game key (' + meta.vertexCount + ' vertices)' );

}
// ---- Water Wars 1.12.1: a bought boat's water mask follows its real waterline
{

	const { BoxGeometry } = await import( '../src/engine/index.js' );
	const { hullVolumeFor } = await import( '../src/game/Boats.js' );
	const hull = new BoxGeometry( 2, 2, 6 ); // a 2 m wide, 6 m long box hull, half under the water
	const vol = hullVolumeFor( hull );
	const p = vol.attributes.position.array;
	let w = 0;
	for ( let i = 0; i < p.length; i += 3 ) w = Math.max( w, Math.abs( p[ i ] ) );
	ok( w > 0.9 && w < 1.0, 'the water mask sits just inside the hull at the waterline (' + w.toFixed( 2 ) + ' m of 1 m)' );

}
// ---- Water Wars 1.12: eight more fish, six of them cheap commons; the odds lean common
{

	const added = [ 'sardine', 'damselfish', 'tomtate', 'ballyhoo', 'sandPerch', 'chub', 'grayTrigger', 'rainbowRunner' ];
	ok( added.every( ( id ) => FISH[ id ] ) && FISH_IDS.filter( ( id ) => ! FISH[ id ].trawl ).length === 52, 'eight new species (52 on the rod in all)' );
	const cheap = added.filter( ( id ) => FISH[ id ].tier === 'common' );
	ok( cheap.length === 6 && cheap.every( ( id ) => FISH[ id ].value[ 1 ] <= 210 && FISH[ id ].value[ 1 ] <= FISH.silverside.value[ 0 ] ), 'six of them are common, no dearer than any common fish before' );
	ok( TIERS.common.chance === 0.46 && TIERS.rare.chance < 0.2 && Math.abs( TIER_IDS.reduce( ( a, t ) => a + TIERS[ t ].chance, 0 ) - 1 ) < 1e-9, 'common bites are likelier, rare ones less so (the odds still add up)' );
	ok( fishValue( 'sardine', 0.03 ) === 60, 'the cheapest catch is $60' );

}
// ---- Water Wars 1.12: the dock is solid to boats, not to swimmers
{

	const { Colliders } = await import( '../src/world/Colliders.js' );
	const { Vector3 } = await import( '../src/engine/index.js' );
	const col = new Colliders();
	col.addBox( new Vector3( 0, 0, 0 ), new Vector3( 1, 2, 5 ), 0, { boatOnly: true } );
	const boat = new Vector3( 1.1, - 0.9, 0 ), swimmer = new Vector3( 1.1, - 0.9, 0 );
	ok( col.resolveCapsule( boat, 0.25, 1.6, 0, true ) && boat.x >= 1.25 - 1e-9, 'a boat\'s hull is pushed off the fender line' );
	ok( ! col.resolveCapsule( swimmer, 0.25, 1.6, 0 ) && swimmer.x === 1.1, 'a swimmer passes under the dock' );
	const { densify, hullOutline } = await import( '../src/game/tug/HullContact.js' );
	const pts = densify( hullOutline( 2.3, 6.5 ), 0.7 );
	let gap = 0;
	for ( let i = 0; i < pts.length; i ++ ) gap = Math.max( gap, Math.hypot( pts[ i ][ 0 ] - pts[ ( i + 1 ) % pts.length ][ 0 ], pts[ i ][ 1 ] - pts[ ( i + 1 ) % pts.length ][ 1 ] ) );
	ok( gap <= 0.7 + 1e-9 && pts.length > 30, 'a big hull is checked at points no more than 0.7 m apart' );

}
// ---- Water Wars 1.11: each boat has its own engine, armour and fittings
{

	const m = new Map();
	const st = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: ( k, v ) => m.set( k, v ) } );
	st.money = 10000000;
	st.career.rep = RANKS[ tugOf( 'trawler' ).rank ].rep;
	st.buy( 'engine' ); st.buy( 'engine' ); st.buy( 'pumps' ); st.buy( 'reel' ); st.buy( 'fishFinder' );
	const lobster = { engine: st.upgrades.engine, pumps: st.upgrades.pumps, finder: st.stats.finder };
	st.buyBoat( 'trawler' );
	ok( st.upgrades.engine === 0 && st.upgrades.pumps === 0 && ! st.stats.finder, 'a new boat starts with the basic engine, pumps and fittings' );
	ok( st.upgrades.reel === 1, 'your tackle comes with you onto the new boat' );
	st.buy( 'armor' );
	ok( st.upgrades.armor === 1 && st.boatGear.trawler.armor === 1, 'an upgrade bought now is fitted to the trawler' );
	st.useBoat( 'lobster' );
	ok( st.upgrades.engine === lobster.engine && st.upgrades.pumps === lobster.pumps && st.stats.finder === lobster.finder && st.upgrades.armor === 0, 'back on the lobster boat: its own engine and pumps, not the trawler\'s armour' );
	st.useBoat( 'trawler' );
	ok( st.upgrades.armor === 1 && st.upgrades.engine === 0, 'and the trawler keeps its own' );
	ok( st.levelsFor( 'lobster' ).engine === lobster.engine && st.levelsFor( 'ship' ).engine === 0, 'the Boats tab can show each boat with its own gear' );
	const st2 = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: () => {} } );
	ok( st2.load() && st2.boat === 'trawler' && st2.upgrades.armor === 1 && st2.boatGear.lobster.engine === lobster.engine, 'each boat\'s gear survives a save' );

	// a save from before 1.11 (one set of upgrades for every boat): each boat you own keeps it
	const old = new Map( [ [ 'watertug.save.v1', JSON.stringify( { v: 1, money: 5, upgrades: { ...defaultUpgrades(), engine: 3, pumps: 2, reel: 2 }, boat: 'trawler', boats: [ 'lobster', 'trawler' ] } ) ] ] );
	const st3 = new GameState( { getItem: ( k ) => old.get( k ) ?? null, setItem: () => {} } );
	ok( st3.load() && st3.upgrades.engine === 3 && st3.boatGear.lobster.engine === 3 && st3.boatGear.trawler.pumps === 2 && st3.upgrades.reel === 2, 'an old save: every boat you own keeps the upgrades you had' );

}
// ---- Water Wars 1.8.3: fuel burns a little faster, in proportion to engine power
{

	ok( fuelBurn( 1 ) > 0.0265 * 1.15 && fuelBurn( 0.15 ) > 0.003, 'diesel burns about 20% faster than before' );
	ok( Math.abs( fuelBurn( 1, 2 ) - 2 * fuelBurn( 1 ) ) < 1e-12, 'twice the engine power burns twice the fuel' );
	const tank0 = UPGRADES.fuel.levels[ 0 ].fuelL;
	ok( tank0 / fuelBurn( 1 ) / 60 > 18 && tank0 / fuelBurn( 1 ) / 60 < 23, 'the starting tank lasts about 20 minutes flat out' );

}
// ---- Water Wars 1.8.2: boats touch only where their hulls do
{

	const hull = hullOutline( 1.55, 4.15 ); // the lobster boat: 3.1 m beam, 8.3 m long
	const at = ( x, z, yaw ) => placeOutline( hull, x, z, yaw, [] );
	ok( hullContact( at( 0, 0, 0 ), at( 3.6, 0, 0 ) ) === null, 'side by side half a metre apart: no contact' );
	const side = hullContact( at( 0, 0, 0 ), at( 2.9, 0, 0 ) );
	ok( side && side.nx < - 0.95 && side.depth > 0.1 && side.depth <= 0.2 + 1e-6, 'overlapping beams touch, pushed apart sideways by the overlap' );
	ok( hullContact( at( 0, 0, 0 ), at( 0, 8.5, Math.PI ) ) === null && hullContact( at( 0, 0, 0 ), at( 0, 8.1, Math.PI ) ) !== null, 'bow to bow: contact only when the stems meet' );
	ok( hullContact( at( 0, 0, 0 ), at( 3.0, 7.9, 0 ) ) === null, 'a boat off the bow quarter, inside the old box, but clear of the tapered bow' );
	ok( hullContact( at( 0, 0, 0 ), at( 6.5, 0, 0 ) ) === null, 'what the old 7 m circle called a collision is open water' );

}
// ---- Water Wars 1.8: stern rod holders
{

	const t = UPGRADES.rodHolders;
	ok( t && t.cat === 'fishing' && t.levels.length === 4 && t.levels.every( ( l, i ) => l.sternRods === i ), 'the rod holder track: none, then 1, 2 and 3 stern rods' );
	ok( gearStats( defaultUpgrades() ).sternRods === 0 && gearStats( { ...defaultUpgrades(), rodHolders: 2 } ).sternRods === 2, 'stern rods come from the upgrade' );
	const m = new Map();
	const st = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: ( k, v ) => m.set( k, v ) } );
	st.money = 5000;
	ok( st.buy( 'rodHolders' ) === null, 'the rod holder costs real money' );
	st.money = t.levels[ 1 ].cost;
	ok( st.buy( 'rodHolders' ) && st.stats.sternRods === 1 && st.money === 0, 'buying the holder gives a stern rod' );

}
// ---- Water Wars 1.7: lifetime earnings and the shared high-score board (1.22: Firebase, a stand-in database)
{

	const m = new Map();
	const st = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: ( k, v ) => m.set( k, v ) } );
	st.addFish( 'leviathan', 20000 );
	const sold = st.sell().total;
	st.earn( 500 );
	st.spend( 300 );
	ok( st.earned === sold + 500 && st.money === sold + 200, 'lifetime earnings count income, not spending' );
	st.furthest = 2;
	st.save();
	const st2 = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: () => {} } );
	ok( st2.load() && st2.earned === st.earned && st2.furthest === 2, 'earnings and the furthest tier survive a save' );
	const snap = snapshotOf( st );
	ok( snap.score === st.earned && snap.giants === 1 && snap.fish === 1 && snap.furthest === 2, 'the high-score row reads the save' );

	const clean = sanitize( { name: '   a very very long captain name   ', score: 1e15, fish: - 5, furthest: 9, active: true, t: Date.now() - 60000 } );
	ok( clean.name.length <= 18 && clean.score === LEADERBOARD_CONFIG.MAX_MONEY && clean.fish === 0 && clean.furthest === 3 && clean.active === false, 'rows are sanitised; stale rows are not active' );
	const merged = oneRunPerPlayer( [ sanitize( { name: 'Ahab', score: 100, fish: 9, t: 1 } ), sanitize( { name: 'ahab', score: 50, fish: 20, t: 2, active: true } ), sanitize( { name: 'Ishmael', score: 70 } ) ] );
	ok( merged.length === 2 && merged[ 0 ].name === 'Ahab' && merged[ 0 ].score === 100 && merged[ 0 ].fish === 20, 'one row per captain with their best stats' );

	// a stand-in Firebase Realtime Database (REST): GET /scores.json (orderBy score, limitToLast), GET and
	// PUT /scores/<id>.json, with the rules of firebase/database.rules.json (the fields checked; a row
	// that lowers a captain's earnings or time at sea is refused, 401)
	const RULES = JSON.parse( readFileSync( new URL( '../firebase/database.rules.json', import.meta.url ), 'utf8' ) ).rules.scores.$captain;
	const FIELDS = Object.keys( RULES ).filter( ( k ) => k[ 0 ] !== '.' && k[ 0 ] !== '$' );
	const db = { ishmael: sanitize( { name: 'Ishmael', score: 70, t: Date.now() } ) };
	let puts = 0, refused = 0, lastQuery = '';
	const DBURL = 'https://water-wars-test-default-rtdb.firebaseio.com';
	const fakeFetch = async ( url, opt = {} ) => {

		const u = new URL( url );
		const m = u.pathname.match( /^\/scores(?:\/([^/]+))?\.json$/ );
		if ( u.origin !== DBURL || ! m ) return { ok: false, status: 404, json: async () => null };
		const id = m[ 1 ] ? decodeURIComponent( m[ 1 ] ) : null;
		if ( opt.method === 'PUT' ) {

			const row = JSON.parse( opt.body ), old = db[ id ];
			const good = FIELDS.every( ( k ) => k in row ) && Object.keys( row ).every( ( k ) => FIELDS.includes( k ) ) &&
				typeof row.name === 'string' && row.name.length <= 18 && typeof row.active === 'boolean' &&
				( ! old || ( row.score >= old.score && row.timePlayed >= old.timePlayed ) );
			if ( ! good ) {

				refused ++;
				return { ok: false, status: 401, json: async () => ( { error: 'Permission denied' } ) };

			}

			puts ++;
			db[ id ] = row;
			return { ok: true, status: 200, json: async () => row };

		}

		if ( id ) return { ok: true, status: 200, json: async () => ( db[ id ] ? JSON.parse( JSON.stringify( db[ id ] ) ) : null ) };
		lastQuery = u.search;
		return { ok: true, status: 200, json: async () => JSON.parse( JSON.stringify( db ) ) };

	};
	const store = new Map();
	const cfg = { ...LEADERBOARD_CONFIG, DATABASE_URL: DBURL + '/' };
	const lb = new Leaderboard( { fetch: fakeFetch, storage: { getItem: ( k ) => store.get( k ) ?? null, setItem: ( k, v ) => store.set( k, v ) }, config: cfg } );
	ok( ! new Leaderboard( { fetch: fakeFetch, config: { ...LEADERBOARD_CONFIG, DATABASE_URL: '' } } ).configured() && lb.configured(), 'the board is online only with a database URL' );
	for ( let i = 0; i < 9; i ++ ) lb.trackTime( 'Ahab', 1, () => ( { score: 1234 } ) );
	ok( puts === 0, 'no sync before SYNC_SECONDS of play' );
	lb.trackTime( 'Ahab', 1.5, () => ( { score: 1234, fish: 3 } ) );
	await new Promise( ( r ) => setTimeout( r, 20 ) );
	const row = db[ rowId( 'Ahab' ) ];
	ok( puts === 1 && row && row.score === 1234 && row.active && row.timePlayed === 10 && Object.keys( row ).sort().join() === FIELDS.slice().sort().join(), 'a sync writes the captain\'s own row to the database, active, with exactly the fields the rules allow' );
	const board = await lb.fetchBoard();
	ok( board.online && board.scores[ 0 ].name === 'Ahab' && board.scores.length === 2 && board.scores[ 0 ].active && lastQuery.includes( 'orderBy=%22score%22' ) && lastQuery.includes( 'limitToLast=100' ), 'the board reads back live, ranked (the top 100 by earnings)' );
	// the same captain on another device, with less: the rules refuse it, and the row there is kept and merged
	const lb2 = new Leaderboard( { fetch: fakeFetch, storage: { getItem: () => null, setItem: () => {} }, config: cfg } );
	const res2 = await lb2.submit( { name: 'ahab', score: 900, fish: 7, timePlayed: 12, active: true, t: Date.now() } );
	const after = db[ rowId( 'Ahab' ) ];
	ok( res2.ok && refused === 1 && after.score === 1234 && after.fish === 7 && after.timePlayed === 12, 'a captain\'s row never goes backwards: a lower one from another device is merged with the best of both' );
	ok( rowId( 'Ahab' ) === 'ahab' && rowId( 'Cap. J/Hook' ) === 'cap~2e~20j~2fhook' && ! /[.$#[\]/]/.test( rowId( 'a.b$c#d[e]f/g' ) ), 'captain names make safe database keys' );
	const offline = new Leaderboard( { fetch: async () => { throw new Error( 'down' ); }, storage: { getItem: ( k ) => store.get( k ) ?? null, setItem: () => {} }, config: cfg } );
	const ob = await offline.fetchBoard();
	ok( ! ob.online && ob.scores.some( ( r ) => r.name === 'Ahab' ), 'offline, the board falls back to this device\'s copy' );

}

// ---- shared multiplayer weather (1.13.4): the same on every computer, smooth, mostly mild
{

	const t0 = 1.8e9;
	ok( JSON.stringify( weatherAt( t0 ) ) === JSON.stringify( weatherAt( t0 ) ), 'the weather at a given moment is always the same (every player works out the same)' );
	let jump = 0, dirJump = 0, prev = weatherAt( t0 );
	const seen = {};
	for ( let t = t0 + 1; t < t0 + 48 * 3600; t += 1 ) {

		const w = weatherAt( t );
		for ( const k of WEATHER_KEYS ) jump = Math.max( jump, Math.abs( w[ k ] - prev[ k ] ) / ( Math.max( ...WEATHER.map( ( x ) => x[ k ] ) ) || 1 ) );
		let d = Math.abs( w.windDir - prev.windDir ); d = Math.min( d, 360 - d );
		dirJump = Math.max( dirJump, d );
		prev = w;

	}

	for ( let i = 0; i < 4000; i ++ ) seen[ WEATHER[ spellKind( i ) ].id ] = ( seen[ WEATHER[ spellKind( i ) ].id ] || 0 ) + 1;
	ok( jump < 0.01 && dirJump < 0.1, `the weather changes smoothly, never in a jump (largest step a second: ${ ( jump * 100 ).toFixed( 2 ) }% of the range, wind ${ dirJump.toFixed( 3 ) }°)` );
	ok( seen.breezy > seen.choppy && seen.choppy > seen.calm && seen.calm > seen.storm && seen.storm > 250, `every kind of weather comes round, storms the rarest (${ JSON.stringify( seen ) })` );
	const mid = weatherAt( Math.floor( t0 / SPELL_S ) * SPELL_S + 60 ), kind = WEATHER.find( ( x ) => x.id === mid.id );
	ok( WEATHER_KEYS.every( ( k ) => Math.abs( mid[ k ] - kind[ k ] ) < 1e-9 ), 'early in a spell the sea is exactly that weather\'s conditions' );

}
// ---- the trawl net (1.13.5): fish, crabs and lobster to keep; protected animals that must go back
{

	const pool = { hab: habitatAt( spots.deep ), depth: 40, tier: 2, hour: 12 };
	let prot = 0, crust = 0, bad = 0, n = 4000;
	const seenP = {};
	for ( let i = 0; i < n; i ++ ) {

		const it = rollNetItem( pool );
		if ( it.protected ) {

			prot ++;
			seenP[ it.id ] = 1;
			if ( ! PROTECTED[ it.id ] || ! ( it.kg > 0 ) ) bad ++;

		} else {

			const f = FISH[ it.species ];
			if ( f.trawl ) crust ++;
			else if ( f.tier !== 'common' && f.tier !== 'uncommon' ) bad ++;
			if ( ! ( it.value > 0 ) || it.kg < f.kg[ 0 ] || it.kg > f.kg[ 1 ] ) bad ++;

		}

	}

	ok( bad === 0, 'a trawl keeps only everyday fish, crabs, lobster and squid; protected animals are named and weighed' );
	ok( prot / n > 0.1 && prot / n < 0.18, `now and then a protected animal is caught (${ ( prot / n * 100 ).toFixed( 1 ) }%)` );
	ok( crust / n > 0.25 && crust / n < 0.45, `a good share of crabs, lobster and squid (${ ( crust / n * 100 ).toFixed( 1 ) }%)` );
	ok( ! seenP.manatee && seenP.dolphin && seenP.seal && seenP.greenTurtle, 'dolphins, seals and turtles offshore, but no manatees in deep water' );
	let manatee = 0;
	for ( let i = 0; i < 3000; i ++ ) if ( rollNetItem( { hab: habitatAt( spots.shallows ), depth: 5, tier: 1 } ).id === 'manatee' ) manatee ++;
	ok( manatee > 0, 'manatees turn up in shallow water' );
	let onRod = 0;
	for ( const s of Object.values( spots ) ) for ( let i = 0; i < 2000; i ++ ) if ( FISH[ pickSpecies( habitatAt( s ), 12 ) ]?.trawl ) onRod ++;
	ok( onRod === 0 && TRAWL_IDS.length === 4, 'crabs, lobster and squid never bite on a rod' );
	const items = [ { protected: true }, { protected: false }, { protected: true, released: true } ];
	ok( protectedLeft( items ) === 1, 'the catch can\'t be kept while a protected animal is still in the net' );
	ok( UPGRADES.trawl && isBoatTrack( 'trawl' ) && gearStats( { trawl: 2 } ).netSize === 12 && gearStats( {} ).trawlNet === 0, 'the trawl net is a per-boat upgrade, none to start' );

}

// ---- 1.13.5: a wide boat moors further out from the pier head (the superyacht rubbed the dock)
{

	ok( berthX( BOATS.lobster ) === 64.5 && berthX( {} ) === 64.5, 'the lobster boat keeps its berth' );
	const side = berthX( BOATS.superyacht ) - BOATS.superyacht.beam / 2;
	ok( side - 62 > 2, `the superyacht's side lies ${ ( side - 62 ).toFixed( 1 ) } m off the pier head` );
	ok( BOATS.superyacht.handling && BOATS.superyacht.handling.waveSmooth > 0 && BOATS.superyacht.speedMul < 2, 'the superyacht rides steadier and drives heavier' );

}
// ---- 1.13.6: the net's warps are a rope: dead astern on a straight course, at an angle after a turn
{

	const L = 17; // half the warp (two knots)
	const stern = { x: 0, z: 0 }, mid = { x: 0, z: - L }, net = { x: 0, z: - 2 * L };
	let hx = 0, hz = 1, yaw = 0; // heading (+z), turning to port then straight
	const angle = () => {

		const bx = - Math.sin( yaw ), bz = - Math.cos( yaw ); // astern
		const nx = net.x - stern.x, nz = net.z - stern.z, n = Math.hypot( nx, nz );
		return Math.acos( Math.max( - 1, Math.min( 1, ( nx * bx + nz * bz ) / n ) ) ) * 180 / Math.PI;

	};
	const step = ( turn, dt = 1 / 30, v = 2 ) => {

		yaw += turn * dt;
		hx = Math.sin( yaw ); hz = Math.cos( yaw );
		stern.x += hx * v * dt; stern.z += hz * v * dt;
		followRope( mid, stern, L );
		followRope( net, mid, L );

	};
	for ( let i = 0; i < 300; i ++ ) step( 0 );
	const straight = angle();
	for ( let i = 0; i < 30 * 8; i ++ ) step( Math.PI / 2 / 8 ); // a 90 degree turn in 8 s
	const afterTurn = angle();
	for ( let i = 0; i < 30 * 40; i ++ ) step( 0 );
	const later = angle();
	ok( straight < 0.5 && afterTurn > 25 && later < 3, `the net streams astern, swings out in a turn and pulls at an angle (${ afterTurn.toFixed( 0 ) }° off), then falls in behind again (${ later.toFixed( 1 ) }°)` );
	const d = Math.hypot( net.x - stern.x, net.z - stern.z );
	ok( d <= 2 * L + 1e-6 && d > 2 * L * 0.9, 'the warps keep their length' );

}
// ---- 1.15.1: towing the trawl net can't run the boat physics away (it used to freeze the game)
{

	const hullSamples = [];
	for ( let i = 0; i < 4; i ++ ) for ( let j = 0; j < 8; j ++ ) hullSamples.push( { position: new Vector3( - 1.1 + i * 0.73, - 0.35, - 3.5 + j * 1.0 ), area: 0.72, bottomY: - 0.6 } );
	const sim = ( script, seconds = 30 ) => {

		const model = { hydro: {}, hullSamples, propeller: new Vector3( 0, - 0.6, - 3.4 ), rudder: { z: - 3.7 }, group: new Group(), setThrottle() {}, setSteering() {}, setPropellerRPM() {} };
		const q = { latency: 0.05, cpuValid: true, version: 0, resultTime: 0, cpu: new Float32Array( 512 ), resultInputs: new Float32Array( 512 ), count: 0,
			allocate( n, k ) { const s = this.count; this.count += k; return s; }, setPoint( i, x, z ) { this.resultInputs[ i * 4 ] = x; this.resultInputs[ i * 4 + 1 ] = z; } };
		const bc = new BoatController( { model, query: q, terrain: { heightAt: () => - 50 }, colliders: {} } );
		bc.contacts = () => {};
		bc.position.set( 0, 0, 0 );
		bc.quaternion.identity();
		bc.moored = false;
		bc.driven = true;
		bc.maxThrust *= 4; // the top engine
		bc.pitchSpeed *= 2;
		let resets = 0, top = 0, t = 0;
		const reset = bc.reset.bind( bc );
		bc.reset = () => { resets ++; reset(); };
		for ( let i = 0; i < seconds * 60; i ++ ) {

			q.version ++;
			q.resultTime = t;
			bc.queueQueries();
			const s = script( t, bc );
			bc.setInput( s.throttle, s.steer || 0, 1 / 60 );
			bc.netDrag = bc.maxThrust * NET_DRAG;
			bc.towDir = ( bc.towDir || new Vector3() ).copy( s.tow( bc ) );
			bc.update( 1 / 60 );
			top = Math.max( top, bc.velocity.length() );
			t += 1 / 60;

		}

		return { resets, top };

	};
	const astern = ( bc ) => new Vector3( 0, 0, - 1 ).applyQuaternion( bc.quaternion ).setY( 0 ).normalize();
	const normal = sim( () => ( { throttle: 1, tow: astern } ) );
	const back = sim( ( t ) => ( { throttle: t < 10 ? 1 : - 1, tow: astern } ) );
	const uturn = sim( ( t ) => ( { throttle: 1, tow: t < 10 ? astern : ( bc ) => astern( bc ).negate() } ) );
	const turn = sim( ( t ) => ( { throttle: 1, steer: t > 10 ? 1 : 0, tow: t < 10 ? astern : ( bc ) => new Vector3( 1, 0, 0 ).applyQuaternion( bc.quaternion ).setY( 0 ).normalize() } ) );
	ok( normal.resets === 0 && normal.top > 5 && normal.top < TOW_MAX - 1.5, `towing the net: well over 10 knots flat out, under the too-fast limit (${ ( normal.top * 1.944 ).toFixed( 1 ) } kn)` );
	ok( [ back, uturn, turn ].every( ( r ) => r.resets === 0 && r.top < 40 ), `going astern, a U-turn or a hard turn with the net out never runs away (top ${ [ back, uturn, turn ].map( ( r ) => r.top.toFixed( 1 ) ).join( ' / ' ) } m/s, no resets)` );

}
// ---- 1.15.2: steering at speed: a short tap of the wheel gives a small, predictable turn, and the boat
// stops turning soon after you let go (the WaveCutter used to keep turning for seconds and never held a line)
{

	const hullSamples = [];
	for ( let i = 0; i < 4; i ++ ) for ( let j = 0; j < 8; j ++ ) hullSamples.push( { position: new Vector3( - 1.1 + i * 0.73, - 0.35, - 3.5 + j * 1.0 ), area: 0.72, bottomY: - 0.6 } );
	const tap = ( thrustK, pitchK, rudderMul, hold ) => {

		const model = { hydro: {}, hullSamples, propeller: new Vector3( 0, - 0.6, - 3.4 ), rudder: { z: - 3.7 }, group: new Group(), setThrottle() {}, setSteering() {}, setPropellerRPM() {} };
		const q = { latency: 0.05, cpuValid: true, version: 0, resultTime: 0, cpu: new Float32Array( 512 ), resultInputs: new Float32Array( 512 ), count: 0,
			allocate( n, k ) { const s = this.count; this.count += k; return s; }, setPoint( i, x, z ) { this.resultInputs[ i * 4 ] = x; this.resultInputs[ i * 4 + 1 ] = z; } };
		const bc = new BoatController( { model, query: q, terrain: { heightAt: () => - 50 }, colliders: {} } );
		bc.contacts = () => {};
		bc.quaternion.identity();
		bc.moored = false;
		bc.driven = true;
		bc.maxThrust *= thrustK;
		bc.pitchSpeed *= pitchK;
		bc.rudderLift *= rudderMul;
		const heading = () => { const f = new Vector3( 0, 0, 1 ).applyQuaternion( bc.quaternion ); return Math.atan2( f.x, f.z ) * 180 / Math.PI; };
		let t = 0, h0 = 0, hRel = 0, top = 0;
		for ( let i = 0; i < 30 * 60; i ++ ) {

			q.version ++;
			q.resultTime = t;
			bc.queueQueries();
			bc.setInput( 1, t >= 15 && t < 15 + hold ? 1 : 0, 1 / 60 );
			bc.update( 1 / 60 );
			t += 1 / 60;
			top = Math.max( top, bc.velocity.length() );
			if ( Math.abs( t - 15 ) < 1 / 120 ) h0 = heading();
			if ( Math.abs( t - 15 - hold ) < 1 / 120 ) hRel = heading();

		}

		return { total: heading() - h0, after: heading() - hRel, top };

	};
	const lobster = tap( 1, 1, 1, 0.5 ), cutter = tap( 7.2, 2.86, 0.85, 0.5 );
	ok( cutter.top > 25 && Math.abs( cutter.total ) < 15 && Math.abs( cutter.after ) < 6 && Math.abs( cutter.total - lobster.total ) < 5, `a half-second tap of the wheel: ${ lobster.total.toFixed( 1 ) }° on the lobster boat, ${ cutter.total.toFixed( 1 ) }° on the WaveCutter at ${ ( cutter.top * 1.944 ).toFixed( 0 ) } kn (${ cutter.after.toFixed( 1 ) }° after letting go)` );

}
// ---- 1.16: the visual boat tilts (bow rise, banking, idle bobbing); the physics body stays upright
{

	const hullSamples = [];
	for ( let i = 0; i < 4; i ++ ) for ( let j = 0; j < 8; j ++ ) hullSamples.push( { position: new Vector3( - 1.1 + i * 0.73, - 0.35, - 3.5 + j * 1.0 ), area: 0.72, bottomY: - 0.6 } );
	const model = { hydro: {}, hullSamples, propeller: new Vector3( 0, - 0.6, - 3.4 ), rudder: { z: - 3.7 }, group: new Group(), setThrottle() {}, setSteering() {}, setPropellerRPM() {} };
	const q = { latency: 0.05, cpuValid: true, version: 0, resultTime: 0, cpu: new Float32Array( 512 ), resultInputs: new Float32Array( 512 ), count: 0,
		allocate( n, k ) { const s = this.count; this.count += k; return s; }, setPoint( i, x, z ) { this.resultInputs[ i * 4 ] = x; this.resultInputs[ i * 4 + 1 ] = z; } };
	const bc = new BoatController( { model, query: q, terrain: { heightAt: () => - 50 }, colliders: {} } );
	bc.contacts = () => {};
	bc.quaternion.identity();
	bc.moored = false;
	bc.driven = true;
	const D = 180 / Math.PI;
	const tilt = ( Q ) => ( { pitch: Math.asin( new Vector3( 0, 0, 1 ).applyQuaternion( Q ).y ) * D, roll: Math.asin( new Vector3( 1, 0, 0 ).applyQuaternion( Q ).y ) * D } );
	let t = 0, rise = 0, bodyMax = 0, bank = 0, dip = 0, bob = 0;
	for ( let i = 0; i < 36 * 60; i ++ ) {

		q.version ++;
		q.resultTime = t;
		bc.queueQueries();
		const throttle = t < 2 ? 0 : t < 26 ? 1 : 0, steer = t >= 14 && t < 20 ? 1 : 0;
		bc.setInput( throttle, steer, 1 / 60 );
		bc.update( 1 / 60 );
		t += 1 / 60;
		const v = tilt( bc.visualQuaternion ), b = tilt( bc.quaternion );
		bodyMax = Math.max( bodyMax, Math.abs( b.pitch ), Math.abs( b.roll ) );
		if ( t > 2 && t < 10 ) rise = Math.max( rise, v.pitch );
		if ( t > 15 && t < 20 ) bank = Math.min( bank, v.roll );
		if ( t > 26 && t < 32 ) dip = Math.min( dip, bc.vis.pitch * D ); // (the dip itself, without the random idle bob)
		if ( t < 2 ) bob = Math.max( bob, Math.abs( v.pitch ), Math.abs( v.roll ) ); // (idle at the start: the end is still settling)

	}

	ok( rise > 3 && rise < 9 && dip < - 0.2 && bank < - 3 && bodyMax < 3, `the visual boat: bow up ${ rise.toFixed( 1 ) }° under full throttle, down ${ ( - dip ).toFixed( 1 ) }° when it eases off, banks ${ ( - bank ).toFixed( 1 ) }° into a port turn; the physics body stays within ${ bodyMax.toFixed( 1 ) }° of level` );
	ok( bob > 0.1 && bob < 3, `idle, it bobs gently (${ bob.toFixed( 2 ) }°)` );
	const p = bc.toVisual( new Vector3( 0, 1, 2 ), new Vector3() );
	ok( Number.isFinite( p.x + p.y + p.z ) && p.distanceTo( bc.toWorld( new Vector3( 0, 1, 2 ), new Vector3() ) ) < 0.5, 'a point on the visual boat stays close to the same point on the physics body' );

}
// ---- 1.16.1: with the net out the boat still turns freely (the pull goes mostly through the middle of the
// hull, not the stern) and tows well over 10 knots
{

	const hullSamples = [];
	for ( let i = 0; i < 4; i ++ ) for ( let j = 0; j < 8; j ++ ) hullSamples.push( { position: new Vector3( - 1.1 + i * 0.73, - 0.35, - 3.5 + j * 1.0 ), area: 0.72, bottomY: - 0.6 } );
	const turn = ( withNet ) => {

		const model = { hydro: {}, hullSamples, propeller: new Vector3( 0, - 0.6, - 3.4 ), rudder: { z: - 3.7 }, group: new Group(), setThrottle() {}, setSteering() {}, setPropellerRPM() {} };
		const q = { latency: 0.05, cpuValid: true, version: 0, resultTime: 0, cpu: new Float32Array( 512 ), resultInputs: new Float32Array( 512 ), count: 0,
			allocate( n, k ) { const s = this.count; this.count += k; return s; }, setPoint( i, x, z ) { this.resultInputs[ i * 4 ] = x; this.resultInputs[ i * 4 + 1 ] = z; } };
		const bc = new BoatController( { model, query: q, terrain: { heightAt: () => - 50 }, colliders: {} } );
		bc.contacts = () => {};
		bc.quaternion.identity();
		bc.moored = false;
		bc.driven = true;
		bc.towZ = - 3.6;
		const half = 17, stern = () => bc.toWorld( new Vector3( 0, 1, - 3.6 ), new Vector3() );
		const s0 = stern(), mid = new Vector3( s0.x, 0, s0.z - half ), net = new Vector3( s0.x, 0, s0.z - 2 * half );
		const yaw = () => { const f = new Vector3( 0, 0, 1 ).applyQuaternion( bc.quaternion ); return Math.atan2( f.x, f.z ); };
		let t = 0, prev = 0, turned = 0, tow = 0;
		for ( let i = 0; i < 35 * 60; i ++ ) {

			q.version ++;
			q.resultTime = t;
			bc.queueQueries();
			bc.setInput( 1, t > 20 ? 1 : 0, 1 / 60 );
			if ( withNet ) {

				const sw = stern(), back = new Vector3( 0, 0, - 1 ).applyQuaternion( bc.quaternion ).setY( 0 ).normalize();
				const taut = Math.max( followRope( mid, sw, half, 0, back ), followRope( net, mid, half, 0, back ) );
				bc.netDrag = bc.maxThrust * NET_DRAG * Math.min( 1, Math.max( 0, ( taut - 0.9 ) / 0.1 ) );
				bc.towDir = new Vector3( mid.x - sw.x, 0, mid.z - sw.z ).normalize();

			}

			bc.update( 1 / 60 );
			t += 1 / 60;
			if ( t > 15 && t < 20 ) tow = Math.max( tow, bc.velocity.length() );
			if ( Math.abs( t - 20 ) < 1 / 120 ) prev = yaw();
			if ( t > 20 ) {

				const y = yaw();
				turned += Math.atan2( Math.sin( y - prev ), Math.cos( y - prev ) );
				prev = y;

			}

		}

		return { turned: turned * 180 / Math.PI, tow };

	};
	const free = turn( false ), net = turn( true );
	ok( net.tow * 1.944 > 11 && net.turned > free.turned * 0.85, `with the net out: ${ ( net.tow * 1.944 ).toFixed( 1 ) } kn, and it turns ${ net.turned.toFixed( 0 ) }° in 15 s with the wheel over (${ free.turned.toFixed( 0 ) }° without the net)` );

}
// ---- 1.18: in a heavy storm the deck stays above the water (the buoyancy spans the hull in use, rights
// toward the wave surface and pushes back hard on a buried hull)
{

	const REAL = new BoatModel();
	const HEAVY = [ [ 2.2, 60, 0.4, 0 ], [ 1.36, 34, 1.1, 1.7 ], [ 0.85, 18.7, - 0.5, 0.5 ], [ 0.51, 10.2, 2.0, 2.1 ] ];
	const water = ( x, z, t ) => {

		let h = 0, gx = 0, gz = 0;
		for ( const [ A, L, dir, ph ] of HEAVY ) {

			const k = 2 * Math.PI / L, w = Math.sqrt( 9.81 * k ), dx = Math.cos( dir ), dz = Math.sin( dir ), a = k * ( x * dx + z * dz ) - w * t + ph;
			h += A * Math.sin( a );
			gx += A * k * dx * Math.cos( a );
			gz += A * k * dz * Math.cos( a );

		}

		return { h, gx, gz };

	};
	const clip = ( def ) => {

		const L = def ? def.length : 8.2, B = def ? def.beam : 3, F = Math.pow( L / 8.2, 0.6 );
		const q = { latency: 0.05, cpuValid: true, version: 0, resultTime: 0, cpu: new Float32Array( 512 ), resultInputs: new Float32Array( 512 ), count: 0,
			allocate( n, k ) { const s = this.count; this.count += k; return s; }, setPoint( i, x, z ) { this.resultInputs[ i * 4 ] = x; this.resultInputs[ i * 4 + 1 ] = z; } };
		const bc = new BoatController( { model: REAL, query: q, terrain: { heightAt: () => - 50 }, colliders: {} } );
		bc.contacts = () => {};
		bc.quaternion.identity();
		bc.moored = false;
		bc.driven = true;
		bc.visualLength = L;
		if ( def ) bc.setHull( { length: L, beam: B } );
		const pts = [ [ 0, F * 1.2, 0.45 * L ], [ 0, F, - 0.45 * L ], [ 0.45 * B, F * 0.9, 0 ], [ - 0.45 * B, F * 0.9, 0 ] ].map( ( a ) => new Vector3( ...a ) );
		let t = 0, frames = 0, under = 0;
		for ( let i = 0; i < 40 * 60; i ++ ) {

			q.version ++;
			q.resultTime = t;
			bc.queueQueries();
			for ( let k = 0; k < q.count; k ++ ) {

				const w = water( q.resultInputs[ k * 4 ], q.resultInputs[ k * 4 + 1 ], t ), len = Math.hypot( 1, w.gx, w.gz );
				q.cpu[ k * 4 ] = w.h;
				q.cpu[ k * 4 + 1 ] = - w.gx / len;
				q.cpu[ k * 4 + 2 ] = - w.gz / len;

			}

			bc.setInput( t > 20 ? 0.6 : 0, 0, 1 / 60 );
			bc.update( 1 / 60 );
			t += 1 / 60;
			if ( t < 5 ) continue;
			frames ++;
			if ( pts.some( ( p ) => { const wp = bc.toVisual( p, new Vector3() ); return water( wp.x, wp.z, t ).h > wp.y; } ) ) under ++;

		}

		return under / frames * 100;

	};
	const lobster = clip( null ), launch = clip( BOATS.oldboat );
	ok( lobster < 3 && launch < 4, `in a heavy storm (crests to 5 m) the deck stays above the water: lobster boat under ${ lobster.toFixed( 1 ) }% of the time, the 14 m old launch ${ launch.toFixed( 1 ) }%` );

}
// ---- 1.18.1: the shared weather rebuilds the wave spectrum only on a real change (not every second: the sea jumped)
{

	let prev = null, rebuilds = 0;
	for ( let t = 1.8e9; t < 1.8e9 + 3600; t ++ ) {

		const w = weatherAt( t );
		if ( spectrumChanged( prev, w ) ) {

			rebuilds ++;
			prev = { ...w };

		}

	}

	ok( rebuilds > 3 && rebuilds < 60 && ! spectrumChanged( { wind: 7, windDir: 25, fetch: 120, swell: 0.48 }, { wind: 7.4, windDir: 30, fetch: 130, swell: 0.5 } ), `the waves are rebuilt ${ rebuilds } times in an hour of shared weather (was 3,600), and not for small drifts` );

}
// ---- 1.18.3: the shared weather moves the sea every frame (it stepped once a second: the waves snapped)
{

	let calls = 0, panels = 0;
	const app = { ui: { applyConditions( c, o ) { calls ++; if ( o && o.panel ) panels ++; } } };
	const W = new SharedWeather( { app, toast() {} } );
	let t = 1.8e9;
	W.clock = () => t;
	W.start();
	calls = 0; panels = 0;
	for ( let i = 0; i < 120; i ++ ) {

		t += 1 / 60;
		W.update( 1 / 60 );

	}

	ok( calls === 120 && panels >= 1 && panels <= 3, `the shared weather applies every frame (${ calls } in 2 s) and refreshes the settings sliders once a second (${ panels })` );

}
// ---- 1.19: treasure diving
{

	const T = new TerrainData();
	const wrecks = placeWrecks( T ), again = placeWrecks( T );
	const byTier = { 1: [], 2: [], 3: [] };
	for ( const w of wrecks ) byTier[ w.tier ].push( w );
	const okDepth = wrecks.every( ( w ) => {

		const [ , , [ d0, d1 ] ] = WRECK_PLAN.find( ( p ) => p[ 0 ] === w.tier );
		const z = dangerZoneAt( w.x, w.z );
		return - w.y >= d0 && - w.y <= d1 && z && z.tier === w.tier && Math.abs( w.x ) <= 1010 && Math.abs( w.z ) <= 1010;

	} );
	ok( WRECK_PLAN.every( ( [ t, n ] ) => byTier[ t ].length === n ) && okDepth && JSON.stringify( wrecks ) === JSON.stringify( again ), `wrecks on the seabed: ${ WRECK_PLAN.map( ( [ t ] ) => byTier[ t ].map( ( w ) => Math.round( - w.y ) + ' m' ).join( ', ' ) ).join( ' | ' ) } (tiers 1 | 2 | 3), the same for every player` );
	ok( wrecks.every( ( w ) => w.chests.length >= 1 && w.chests.every( ( c ) => Math.hypot( c.x - w.x, c.z - w.z ) < 10 ) ), 'each wreck has its chests beside it' );
	// loot: better the further out; rare gear only for kit that isn't maxed
	const avg = ( t ) => { let s = 0; for ( let i = 0; i < 400; i ++ ) s += rollLoot( t, defaultUpgrades(), rng ).cash; return s / 400; };
	const a1 = avg( 1 ), a2 = avg( 2 ), a3 = avg( 3 );
	const maxed = defaultUpgrades();
	for ( const k of [ 'line', 'reel', 'rod', 'bait', 'chum', 'scuba' ] ) maxed[ k ] = UPGRADES[ k ].levels.length - 1;
	let gearMaxed = 0;
	for ( let i = 0; i < 400; i ++ ) if ( rollLoot( 3, maxed, rng ).gear ) gearMaxed ++;
	ok( a1 < a2 && a2 < a3 && a3 > 5000 && a3 < 12000 && gearMaxed === 0, `chests pay more the further out (${ Math.round( a1 ).toLocaleString() } / ${ Math.round( a2 ).toLocaleString() } / ${ Math.round( a3 ).toLocaleString() } on average), and never offer gear you've maxed` );
	ok( rollLoot( 2, defaultUpgrades(), () => 0.999, MAP_MUL ).cash > LOOT[ 2 ].cash[ 1 ] * 2 && ! rollLoot( 2, defaultUpgrades(), () => 0, MAP_MUL ).map, 'a treasure-map chest pays about three times as much (and holds no further map)' );
	// air: the gear's rating matters
	let air = 150, deep = 150;
	for ( let i = 0; i < 60; i ++ ) {

		air = breathe( air, 150, 1, true, 30, 40 );
		deep = breathe( deep, 150, 1, true, 60, 40 );

	}

	ok( air === 90 && deep === 0 && breathe( 0, 150, 1, false, 0, 40 ) > 30, 'air lasts its full time within the gear\'s depth rating, three times faster below it, and refills at the surface' );
	ok( UPGRADES.scuba && UPGRADES.scuba.cat === 'diving' && ! isBoatTrack( 'scuba' ) && UPGRADES.scuba.levels.every( ( l, i, a ) => ! i || ( l.airS > a[ i - 1 ].airS && l.depthRating > a[ i - 1 ].depthRating ) ), 'scuba gear: your own kit (it goes with you), each level more air and a deeper rating' );
	ok( UPGRADES.scuba.levels[ UPGRADES.scuba.levels.length - 1 ].depthRating >= Math.max( ...byTier[ 3 ].map( ( w ) => - w.y ) ), 'the best gear is rated for the deepest wreck' );
	// the save
	const m = new Map();
	const st = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: ( k, v ) => m.set( k, v ) } );
	st.diving.found.push( 'w1-0' );
	st.diving.opened[ 'w1-0-c0' ] = 123;
	st.diving.maps.push( { id: 'tx', tier: 2, x: 1, y: - 30, z: 2 } );
	st.save();
	const st2 = new GameState( { getItem: ( k ) => m.get( k ) ?? null, setItem: () => {} } );
	ok( st2.load() && st2.diving.found[ 0 ] === 'w1-0' && st2.diving.opened[ 'w1-0-c0' ] === 123 && st2.diving.maps[ 0 ].id === 'tx', 'wrecks found, chests opened and treasure maps are saved' );

}
// ---- 1.21: audio settings: a volume for each group of sounds, kept in the browser
{

	// saved and loaded; anything broken or missing falls back to the defaults
	const m = new Map();
	const store = { getItem: ( k ) => m.get( k ) ?? null, setItem: ( k, v ) => m.set( k, v ) };
	saveAudioSettings( store, { master: 0.5, nature: 0.2, boat: 0, effects: 0.75, impacts: 1, muted: true } );
	const back = loadAudioSettings( store );
	m.set( AUDIO_KEY, '{"master":7,"boat":"loud","nature":-1}' );
	const odd = loadAudioSettings( store );
	m.set( AUDIO_KEY, 'not json' );
	const junk = loadAudioSettings( store );
	ok( back.master === 0.5 && back.nature === 0.2 && back.boat === 0 && back.effects === 0.75 && back.muted === true &&
		odd.master === 1 && odd.boat === AUDIO_DEFAULTS.boat && odd.nature === 0 && ! odd.muted &&
		JSON.stringify( junk ) === JSON.stringify( AUDIO_DEFAULTS ) && JSON.stringify( loadAudioSettings( null ) ) === JSON.stringify( AUDIO_DEFAULTS ),
	'audio settings are saved and loaded; out-of-range, wrong or broken ones fall back safely' );
	ok( AUDIO_GROUPS[ 0 ].id === 'master' && AUDIO_BUSES.join() === 'nature,boat,effects,impacts', `five volumes: ${ AUDIO_GROUPS.map( ( g ) => g.name ).join( ', ' ) }` );

	// the soundscape's graph, on a stand-in Web Audio context: every sound reaches the speakers through
	// exactly one of the volume groups, and each group's volume sets its gain
	const made = [];
	const node = ( kind ) => {

		const n = { kind, outs: [], connect( d ) { this.outs.push( d ); return d; }, disconnect() { this.outs = []; } };
		const param = ( v ) => ( { value: v, setTargetAtTime( x ) { this.value = x; } } );
		n.gain = param( 1 ); n.frequency = param( 1 ); n.Q = param( 1 ); n.pan = param( 0 );
		n.threshold = param( 0 ); n.knee = param( 0 ); n.ratio = param( 1 ); n.attack = param( 0 ); n.release = param( 0 );
		n.positionX = param( 0 ); n.positionY = param( 0 ); n.positionZ = param( 0 );
		made.push( n );
		return n;

	};

	const ctx = {
		currentTime: 0, state: 'running', destination: node( 'destination' ),
		createGain: () => node( 'gain' ), createBiquadFilter: () => node( 'filter' ), createPanner: () => node( 'panner' ),
		createStereoPanner: () => node( 'stereo' ), createDynamicsCompressor: () => node( 'limiter' ),
	};
	const ss = new SoundScape( { baseUrl: '/' } );
	applyAudio( ss, { master: 0.8, nature: 0.5, boat: 0.25, effects: 1, impacts: 0 } );
	ss.ctx = ctx;
	ss._build();
	const groups = new Map( [ [ ss.busNature, 'nature' ], [ ss.natureDirect, 'nature' ], [ ss.underBed, 'nature' ], [ ss.busBoat, 'boat' ], [ ss.busFx, 'effects' ], [ ss.fxNear, 'effects' ], [ ss.near, 'impacts' ] ] );
	// the groups a node's sound passes through on its way to the speakers
	const via = ( n, seen = new Set() ) => {

		if ( n === ctx.destination ) return [ [] ];
		if ( seen.has( n ) ) return [];
		seen.add( n );
		const out = [];
		for ( const d of n.outs ) for ( const p of via( d, seen ) ) out.push( groups.has( n ) ? [ groups.get( n ), ...p ] : p );
		return out;

	};

	const want = {
		surf_far: 'nature', wind: 'nature', palms: 'nature', crickets: 'nature', pier_lap: 'nature', under_reef: 'nature', birds_dawn: 'nature', whale_song: 'nature',
		boat_engine: 'boat', boat_rush: 'boat', boat_lap: 'boat', reel_wind: 'effects', reel_drag: 'effects', line_strain: 'effects',
	};
	const bad = [];
	for ( const [ name, g ] of Object.entries( want ) ) {

		const paths = via( ss._dest[ name ] );
		if ( ! paths.length || ! paths.every( ( p ) => p.length === 1 && p[ 0 ] === g ) ) bad.push( `${ name }: ${ JSON.stringify( paths ) }` );

	}

	for ( const [ n, g ] of [ [ ss.foot, 'effects' ], [ ss.boatSum, 'boat' ], [ ss.rod, 'effects' ], [ ss.near, 'impacts' ], [ ss.fxNear, 'effects' ] ] ) {

		const paths = via( n );
		if ( ! paths.length || ! paths.every( ( p ) => p.length === 1 && p[ 0 ] === g ) ) bad.push( `${ g }: ${ JSON.stringify( paths ) }` );

	}

	ok( ! bad.length, `every sound reaches the speakers through one volume group (beds, the boat, the rod, footsteps, guns)${ bad.length ? ': ' + bad.join( '; ' ) : '' }` );
	const g0 = [ ss.master.gain.value, ss.busNature.gain.value, ss.busBoat.gain.value, ss.busFx.gain.value, ss.near.gain.value ];
	ss.setBusVolume( 'impacts', 1 );
	ss.setMuted( true );
	ok( Math.abs( g0[ 0 ] - 0.64 ) < 1e-9 && g0[ 1 ] === 0.25 && g0[ 2 ] === 0.0625 && g0[ 3 ] === 1 && g0[ 4 ] === 0 && ss.near.gain.value === 1 && ss.master.gain.value === 0 && readAudio( ss ).impacts === 1 && readAudio( ss ).muted,
	'each volume sets its group\'s gain (on the same taper as the master), and mute silences it all' );

}
// ---- 1.23: mobile mode: detection, live switching, the override, touch controls' keys, the graphics profile
{

	// a stand-in window: media queries, touch points, a viewport
	const fakeWin = ( { touch = 0, coarse = false, fine = true, hover = true, w = 1600, h = 900, ua = 'Mozilla/5.0 (Windows NT 10.0)', search = '', store = new Map() } = {} ) => {

		const listeners = {};
		const cls = new Set();
		return {
			navigator: { maxTouchPoints: touch, userAgent: ua },
			matchMedia: ( q ) => ( { matches: q === '(pointer: coarse)' ? coarse : q === '(any-pointer: fine)' ? fine : q === '(hover: hover)' ? hover : false, addEventListener() {} } ),
			innerWidth: w, innerHeight: h,
			location: { search },
			localStorage: { getItem: ( k ) => store.get( k ) ?? null, setItem: ( k, v ) => store.set( k, v ) },
			document: { documentElement: { classList: { toggle: ( c, on ) => ( on ? cls.add( c ) : cls.delete( c ) ), contains: ( c ) => cls.has( c ) } } },
			addEventListener: ( t, fn ) => ( listeners[ t ] = listeners[ t ] || [] ).push( fn ),
			fire: ( t, e ) => ( listeners[ t ] || [] ).forEach( ( fn ) => fn( e ) ),
			cls,
		};

	};

	const desktop = readCaps( fakeWin() );
	const phone = readCaps( fakeWin( { touch: 5, coarse: true, fine: false, hover: false, w: 844, h: 390, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)' } ) );
	const tablet = readCaps( fakeWin( { touch: 5, coarse: true, fine: false, hover: false, w: 1180, h: 820 } ) );
	const touchLaptop = readCaps( fakeWin( { touch: 10, coarse: false, fine: true, hover: true, w: 1536, h: 864 } ) );
	const oddPhone = readCaps( fakeWin( { touch: 5, coarse: false, fine: false, hover: false, w: 412, h: 915 } ) ); // reports no coarse pointer
	ok( ! looksMobile( desktop ) && looksMobile( phone ) && looksMobile( tablet ) && ! looksMobile( touchLaptop ) && looksMobile( oddPhone ),
		'detection: a phone, a tablet and a phone that misreports its pointer are mobile; a desktop and a touch-screen laptop with a mouse are not' );
	ok( resolveMode( 'mobile', desktop ) === 'mobile' && resolveMode( 'desktop', phone ) === 'desktop' && resolveMode( 'auto', touchLaptop, 'touch' ) === 'mobile' && resolveMode( 'auto', phone, 'mouse' ) === 'desktop' && resolveMode( 'junk', phone ) === 'mobile',
		'the override wins (auto | mobile | desktop); in auto the input actually used decides' );
	// the mode object: live switching, listeners, <html> classes, the saved override
	const store = new Map();
	const win = fakeWin( { touch: 10, coarse: false, fine: true, hover: true, store } );
	const dm = new DeviceMode( { win } ).watch();
	const seen = [];
	dm.onChange( ( m, why ) => seen.push( m + ':' + why ) );
	const start = dm.mode;
	win.fire( 'pointerdown', { pointerType: 'touch' } );
	const afterTouch = dm.mode;
	win.fire( 'pointerdown', { pointerType: 'mouse' } );
	const afterMouse = dm.mode;
	dm.setOverride( 'mobile' );
	win.fire( 'pointerdown', { pointerType: 'mouse' } );
	ok( start === 'desktop' && afterTouch === 'mobile' && afterMouse === 'desktop' && dm.mode === 'mobile' && win.cls.has( 'is-mobile' ) && ! win.cls.has( 'is-desktop' ) &&
		seen.join() === 'mobile:touch,desktop:mouse,mobile:override' && store.get( MODE_KEY ) === 'mobile',
		'a touch-screen laptop switches to touch controls on a touch and back on a mouse click; a forced mode holds, is kept, and marks <html>' );
	const dm2 = new DeviceMode( { win: fakeWin( { store } ) } );
	const dm3 = new DeviceMode( { win: fakeWin( { search: '?mode=desktop', touch: 5, coarse: true, fine: false, hover: false, w: 844, h: 390 } ) } );
	ok( dm2.override === 'mobile' && dm2.isMobile && dm3.override === 'desktop' && ! dm3.isMobile, 'the override is remembered, and ?mode= in the URL sets it' );
	// the joystick and the prompt
	const keys = ( x, y ) => [ ...stickKeys( x, y ) ].sort().join();
	ok( keys( 0.1, 0.1 ) === '' && keys( 0, - 0.6 ) === 'KeyW' && keys( 0.5, 0.5 ) === 'KeyD,KeyS' && keys( - 1, 0 ) === 'KeyA,ShiftLeft' && keys( 0, 0.95 ) === 'KeyS,ShiftLeft',
		'the joystick: a dead zone, the four directions and diagonals, Shift at the rim' );
	ok( promptAction( 'E' ).key === 'KeyE' && promptAction( 'Space' ).key === 'Space' && promptAction( 'LMB' ).mouse === 'left' && promptAction( 'RMB' ).mouse === 'right' && promptAction( 'Q' ).key === 'KeyQ' && promptAction( '!' ) === null,
		'tapping a prompt presses its key (or mouse button)' );
	// the graphics profiles
	const D = PROFILES.desktop, M = PROFILES.mobile;
	ok( D.renderScale === 1 && D.shadowSize === 2048 && D.oceanGrid === 32 && D.refractionScale === 0.5 && D.ssr === true && D.shafts === null && D.motionBlur === null,
		'the desktop profile is the game as it was' );
	ok( M.renderScale < D.renderScale && M.renderScale >= 0.5 && M.shadowSize < D.shadowSize && M.oceanGrid < D.oceanGrid && M.refractionScale < D.refractionScale && ! M.ssr && M.shafts === 0 && M.motionBlur === 0 && profileFor( 'mobile' ) === M && profileFor( 'x' ) === D,
		`the mobile profile is lighter everywhere (render ${ M.renderScale * 100 }%, shadows ${ M.shadowSize }, ocean grid ${ M.oceanGrid }, no reflections, shafts or motion blur)` );
	ok( outputDpr( M, 3 ) === 1 && outputDpr( D, 2 ) === 1 && outputDpr( M, 0.75 ) === 0.75, 'the output is capped at 1 pixel per CSS pixel on high-density screens' );

}
// ---- 1.24: full screen on phones with the Fullscreen API (1.24.4: no Home Screen web app)
{

	const w = ( api ) => ( { document: { fullscreenEnabled: api, documentElement: api ? { requestFullscreen() {} } : {} } } );
	ok( fullscreenSupport( w( true ) ).api && ! fullscreenSupport( w( false ) ).api, 'full screen where the browser allows it (Android, iPad); none on iPhone Safari' );
	const html = readFileSync( new URL( '../index.html', import.meta.url ), 'utf8' );
	ok( ! /rel="manifest"|apple-mobile-web-app|apple-touch-icon/.test( html ) && ! existsSync( new URL( '../public/manifest.webmanifest', import.meta.url ) ),
		'no Home Screen web app: no manifest, no Apple Home Screen tags' );

}
// ---- 1.24.1: the touch buttons say what they do (Water Tug: Cast / Reel, the winch with a tow on)
{

	const s = ( o ) => { const L = buttonLabels( o ); return `${ L.action.label }/${ L.action.sub }|${ L.alt.label }/${ L.alt.sub }`; };
	ok( s( {} ) === 'Cast/|Reel/' && s( { rod: true } ) === 'Cast/|Reel/' && s( { aboard: true } ) === 'Cast/|Reel/' && s( { towing: true } ) === 'Cast/|Reel/' &&
		s( { aboard: true, towing: true } ) === 'Heave/Q|Pay out/Z' && s( { aboard: true, towing: true, rod: true } ) === 'Cast/|Reel/',
	'touch buttons: Cast and Reel; aboard with a tow on they work the winch (Heave Q, Pay out Z) unless the rod is out' );
	const L = buttonLabels( { aboard: true, towing: true } );
	ok( L.action.key === 'KeyQ' && L.alt.key === 'KeyZ' && ! buttonLabels( {} ).action.key, 'the winch buttons hold Q and Z; Cast and Reel stay the mouse buttons' );

}
// ---- 1.24.1: image textures fit a phone's GPU memory (an iPhone failed to load with them full size)
{

	const c = ( w, h, m ) => { const r = cappedSize( w, h, m ); return r.width + 'x' + r.height; };
	ok( c( 4096, 2048, 512 ) === '512x256' && c( 1024, 1024, 512 ) === '512x512' && c( 512, 512, 512 ) === '512x512' && c( 2048, 1024, Infinity ) === '2048x1024' && c( 3, 600, 512 ) === '1x300',
		'image textures are halved until they fit the cap (none on desktop)' );
	const img = { width: 4, height: 2, data: new Uint8Array( 4 * 2 * 4 ).map( ( _, i ) => ( i % 4 === 0 ? ( i < 16 ? 100 : 200 ) : 0 ) ) };
	const s = shrinkRGBA( img, 2 );
	ok( s.width === 2 && s.height === 1 && s.data.length === 8 && s.data[ 0 ] === 150 && shrinkRGBA( img, 8 ) === img,
		'the whale\'s PNG maps are box-filtered down on phones, untouched on desktop' );
	ok( PROFILES.mobile.maxImageSize === 512 && PROFILES.desktop.maxImageSize === Infinity, 'phones load image textures at 512 px at most; desktops at full size' );

}
// ---- 1.24.2: the loading bar's percentage follows the expected time of each stage, learnt per device
{

	let t = 0;
	const m = new Map();
	const store = { getItem: ( k ) => m.get( k ) ?? null, setItem: ( k, v ) => m.set( k, v ) };
	const phone = new LoadPlan( 'mobile', store, () => t );
	const starts = STAGES.map( ( s ) => phone.begin( s ).p );
	const warm = phone.begin( 'warmup1' );
	ok( starts.every( ( p, i ) => ! i || p >= starts[ i - 1 ] ) && starts[ 0 ] === 0 && warm.p < 0.5 && warm.until > 0.6 && warm.ms === TYPICAL.mobile.warmup1 * 1000,
		`on a phone the warm-up (where an iPhone does its real compiling) gets most of the bar: ${ Math.round( warm.p * 100 ) }% to ${ Math.round( warm.until * 100 ) }%, not the last 4%` );
	const desk = new LoadPlan( 'desktop', null, () => t ).begin( 'compile' );
	ok( desk.until - desk.p > 0.5, `on a desktop compiling the shaders is most of it (${ Math.round( ( desk.until - desk.p ) * 100 ) }% of the bar)` );
	// a load on this phone: the times it really took are kept, and the next load's bar follows them
	t = 0;
	const run = new LoadPlan( 'mobile', store, () => t );
	for ( const s of STAGES ) {

		run.begin( s );
		t += s === 'warmup1' ? 40000 : s === 'compile' ? 2000 : 1000;

	}

	run.finish();
	const next = new LoadPlan( 'mobile', store, () => t );
	const kept = JSON.parse( m.get( LOAD_TIMES_KEY ) ).mobile;
	ok( kept.warmup1 === 40 && kept.compile === 2 && next.expect.warmup1 === 40 && Math.abs( next.total - ( 40 + 2 + 10 ) ) < 1e-9,
		'the stages\' real times on this device are kept, and the next load\'s bar follows them' );
	t = 0;
	const again = new LoadPlan( 'mobile', store, () => t );
	for ( const s of STAGES ) {

		again.begin( s );
		t += s === 'warmup1' ? 20000 : 1000;

	}

	again.finish();
	ok( JSON.parse( m.get( LOAD_TIMES_KEY ) ).mobile.warmup1 === 30 && new LoadPlan( 'desktop', store ).expect.compile === TYPICAL.desktop.compile,
		'blended with the last time (one slow load does not skew it for good), and kept apart per mode' );

}
// ---- Water Tug (Phase 1): the vessels a tug works with
{

	const models = new Set( [ 'ship', 'oldboat', 'sportfisher', 'trawler' ] );
	ok( VESSEL_IDS.length >= 6 && VESSEL_IDS.every( ( id ) => {

		const t = VESSEL_TYPES[ id ];
		return t.id === id && [ 'barge', 'ship', 'disabled' ].includes( t.category ) && t.mass > 0 && t.ct > 0 && t.length > t.beam && t.names.length &&
			Math.abs( t.tow.bow[ 2 ] ) < t.length / 2 && t.tow.bow[ 2 ] > 0 && t.tow.stern[ 2 ] < 0 && Math.abs( t.tow.stern[ 2 ] ) < t.length / 2 &&
			( ! t.model || ( models.has( t.model.model ) && existsSync( new URL( `../public/models/boats/${ t.model.model }.json`, import.meta.url ) ) ) );

	} ), 'every vessel type has a category, a mass, tow points fore and aft inside her hull, and a model that ships (or a procedural barge)' );
	ok( [ 'barge', 'ship', 'disabled' ].every( ( c ) => VESSEL_IDS.some( ( id ) => VESSEL_TYPES[ id ].category === c ) ), 'barges, ships and broken-down boats' );
	ok( VESSEL_TYPES.freighter.model.model === 'ship' && VESSEL_TYPES.launch.model.model === 'oldboat', 'the Iron Kraken\'s hull is the freighter, the Crimson Corsair\'s the launch' );
	ok( VESSEL_TYPES.barge.mass > 30 * 3200 && VESSEL_TYPES.freighter.mass > VESSEL_TYPES.barge.mass, 'a loaded barge outweighs the lobster tug many times over; the freighter more' );

}
// ---- Water Tug (Phase 1): the towline
{

	const line = new TowlineModel( { ...TOWLINE, length: 20 } );
	ok( line.step( 1 / 120, 0, 0, 0, 19, 0, 0, 0, 0, 5000, 200000 ) === 0 && line.tension === 0, 'slack: no pull' );
	ok( line.step( 1 / 120, 0, 0, 0, 19, 0, 0, 0, - 3, 5000, 200000 ) === 0, 'a slack line never pushes, however fast the ends close' );
	const T = line.step( 1 / 120, 0, 0, 0, 21, 0, 0, 0, 0, 5000, 200000 );
	ok( Math.abs( T - TOWLINE.mbl / ( TOWLINE.stretchAtBreak * 20 ) ) < 1e-6 && line.nz === 1, 'stretched a metre: k = MBL / (strain at break x length), pulling the ends together' );
	const short = new TowlineModel( { ...TOWLINE, length: 8 } ), long = new TowlineModel( { ...TOWLINE, length: 50 } );
	ok( short.stiffness > long.stiffness * 5, 'a short line is stiff, a long one springy' );
	// the winch heaves in, slows under load, stalls past its pull; pays out
	const w = new TowlineModel( { ...TOWLINE, length: 30 } );
	w.winch = 1;
	for ( let i = 0; i < 120; i ++ ) w.step( 1 / 120, 0, 0, 0, 10, 0, 0, 0, 0, 5000, 200000 );
	ok( Math.abs( w.length - ( 30 - TOWLINE.heaveRate ) ) < 1e-6, `slack, it heaves in at ${ TOWLINE.heaveRate } m/s` );
	const stall = new TowlineModel( { ...TOWLINE, length: 20 } );
	stall.winch = 1;
	stall.step( 1 / 120, 0, 0, 0, 20 + 20 * TOWLINE.stretchAtBreak * 0.7, 0, 0, 0, 0, 5000, 200000 );
	const before = stall.length;
	stall.step( 1 / 120, 0, 0, 0, 20 + 20 * TOWLINE.stretchAtBreak * 0.7, 0, 0, 0, 0, 5000, 200000 );
	ok( stall.length === before && stall.tension > TOWLINE.winchPull * TOWLINE.mbl, 'past its pull the winch stalls' );
	w.winch = - 1;
	const l0 = w.length;
	w.step( 0.5, 0, 0, 0, 10, 0, 0, 0, 0, 5000, 200000 );
	ok( Math.abs( w.length - l0 - TOWLINE.payRate * 0.5 ) < 1e-6, 'it pays out' );
	w.winch = - 1;
	for ( let i = 0; i < 100; i ++ ) w.step( 1, 0, 0, 0, 10, 0, 0, 0, 0, 5000, 200000 );
	ok( w.length === TOWLINE.maxLength, 'never more than all of it' );
	// parting: far past the breaking load at once, or past it for a moment
	const snap = new TowlineModel( { ...TOWLINE, length: 10 } );
	snap.step( 1 / 120, 0, 0, 0, 10 + 10 * TOWLINE.stretchAtBreak * 1.4, 0, 0, 0, 0, 5000, 200000 );
	ok( snap.snapped && snap.step( 1 / 120, 0, 0, 0, 30, 0, 0, 0, 0, 5000, 200000 ) === 0, 'far past its breaking load it parts at once, and then pulls nothing' );
	const hold = new TowlineModel( { ...TOWLINE, length: 10 } );
	let n = 0;
	while ( ! hold.snapped && n < 120 ) { hold.step( 1 / 120, 0, 0, 0, 10 + 10 * TOWLINE.stretchAtBreak * 1.05, 0, 0, 0, 0, 5000, 200000 ); n ++; }
	ok( hold.snapped && n > 12 && n < 25, `a little past it, it holds for a moment, then parts (${ ( n / 120 ).toFixed( 2 ) } s)` );
	ok( lineSag( 20, 20 ) === 0 && lineSag( 20, 24 ) > 5 && lineSag( 20, 24 ) < 6, 'a slack line hangs in a curve as long as the line paid out' );

}
// ---- Water Tug (Phase 1): towing with the real tug physics (BoatController substeps, Towing's coupling)
{

	const hullSamples = [];
	for ( let i = 0; i < 4; i ++ ) for ( let j = 0; j < 8; j ++ ) hullSamples.push( { position: new Vector3( - 1.1 + i * 0.73, - 0.35, - 3.5 + j * 1.0 ), area: 0.72, bottomY: - 0.6 } );
	const HOOK = new Vector3( 0, 1.4, - 3.1 ), LEVER = 0.45;
	// the tug heading +z with a vessel dead astern on the line; script( t ) -> { throttle, steer }
	const tow = ( typeId, { length = 25, gap = 3, mbl = TOWLINE.mbl, seconds = 60, v0 = 0, script = () => ( { throttle: 1 } ) } = {} ) => {

		const model = { hydro: {}, hullSamples, propeller: new Vector3( 0, - 0.6, - 3.4 ), rudder: { z: - 3.7 }, group: new Group(), setThrottle() {}, setSteering() {}, setPropellerRPM() {} };
		const q = { latency: 0.05, cpuValid: true, version: 0, resultTime: 0, cpu: new Float32Array( 512 ), resultInputs: new Float32Array( 512 ), count: 0,
			allocate( n, k ) { const s = this.count; this.count += k; return s; }, setPoint( i, x, z ) { this.resultInputs[ i * 4 ] = x; this.resultInputs[ i * 4 + 1 ] = z; } };
		const bc = new BoatController( { model, query: q, terrain: { heightAt: () => - 50 }, colliders: {} } );
		bc.contacts = () => {};
		bc.position.set( 0, 0, 0 );
		bc.quaternion.identity();
		bc.velocity.set( 0, 0, v0 );
		bc.moored = false;
		bc.driven = true;
		const type = VESSEL_TYPES[ typeId ];
		// Towing.pullPoint: the line is measured from, and pulls at, the tow post's place eased toward the middle
		const pull = ( out ) => bc.toWorld( out.set( HOOK.x, bc.com.y, bc.com.z + ( HOOK.z - bc.com.z ) * LEVER ), out );
		const body = new Hull2D( type, { x: 0, z: pull( new Vector3() ).z - ( length - gap ) - type.tow.bow[ 2 ], yaw: 0 } ); // gap: the slack
		const line = new TowlineModel( { ...TOWLINE, mbl, length } );
		const A = new Vector3(), com = new Vector3(), pB = { x: 0, z: 0 }, vB = { x: 0, z: 0 };
		const ext = { f: new Vector3(), p: new Vector3() };
		const tugM = bc.mass * ( 1 + bc.addedMass.z );
		let steps = 0;
		bc.preStep = ( h ) => {

			steps ++;
			pull( A );
			body.toWorld( 0, type.tow.bow[ 2 ], pB );
			const w = bc.angular, c = bc.toWorld( bc.com, com );
			const vax = bc.velocity.x + w.y * ( A.z - c.z ) - w.z * ( A.y - c.y ), vaz = bc.velocity.z + w.x * ( A.y - c.y ) - w.y * ( A.x - c.x );
			body.pointVel( pB.x, pB.z, vB );
			const T = line.step( h, A.x, A.z, pB.x, pB.z, vax, vaz, vB.x, vB.z, tugM, body.massAlong( line.nx, line.nz ) );
			if ( T > 0 ) {

				ext.f.set( line.nx * T, 0, line.nz * T );
				ext.p.copy( A );
				bc.ext.push( ext );
				body.addForceAt( - line.nx * T, - line.nz * T, pB.x, pB.z );

			}

			body.step( h, { groundAt: () => - 50 } );

		};
		let resets = 0, t = 0, peak = 0;
		const reset = bc.reset.bind( bc );
		bc.reset = () => { resets ++; reset(); };
		const log = [];
		for ( let i = 0; i < seconds * 60; i ++ ) {

			q.version ++;
			q.resultTime = t;
			bc.queueQueries();
			const s = script( t, bc );
			bc.setInput( s.throttle, s.steer || 0, 1 / 60 );
			bc.update( 1 / 60 );
			peak = Math.max( peak, line.tension );
			if ( i % 60 === 59 ) log.push( { t: t + 1 / 60, tug: bc.velocity.length(), tow: body.speed, T: line.tension, dist: line.dist, yaw: body.yaw, tugYaw: bc.getYaw() } );
			t += 1 / 60;

		}

		return { bc, body, line, resets, peak, log, steps, finite: body.isFinite() && bc.isFinite() };

	};

	// a helmsman: steers for a heading (yaw rad) without overdoing it
	const helm = ( bc, yaw ) => Math.max( - 1, Math.min( 1, Math.atan2( Math.sin( yaw - bc.getYaw() ), Math.cos( yaw - bc.getYaw() ) ) * 2.5 - bc.angular.y * 3 ) );
	// a steady tow: the tug takes the strain, her pull gets a 230 t barge going, slowly, and the barge follows her
	// round a 40 degree turn
	const run = tow( 'barge', { seconds: 90, script: ( t, bc ) => ( { throttle: t < 60 ? Math.min( 1, t / 8 ) : 0, steer: helm( bc, t < 30 ? 0 : 0.7 ) } ) } );
	const at = ( s ) => run.log[ Math.round( s ) - 1 ];
	ok( run.steps > 90 * 110 && run.finite && run.resets === 0, `the line and the barge step with the tug's 120 Hz substeps (${ run.steps } steps, no resets)` );
	ok( at( 10 ).tow > 0.3 && at( 10 ).tow < at( 30 ).tow && at( 30 ).tow > 1.2, `the pull gets her going, slowly: ${ at( 10 ).tow.toFixed( 2 ) } m/s after 10 s, ${ at( 30 ).tow.toFixed( 2 ) } after 30` );
	ok( at( 30 ).T > 8000 && run.peak < TOWLINE.mbl * 0.75 && ! run.line.snapped, `a steady tow strains the line well within its breaking load (${ ( at( 30 ).T / 1000 ).toFixed( 1 ) } kN, peak ${ ( run.peak / 1000 ).toFixed( 1 ) } kN)` );
	ok( Math.abs( at( 29 ).yaw ) < 0.05 && Math.abs( at( 60 ).yaw - 0.7 ) < 0.3 && Math.abs( at( 60 ).tugYaw - 0.7 ) < 0.2, `she follows the tug round the turn (tug ${ ( at( 60 ).tugYaw * 57.3 ).toFixed( 0 ) } deg, barge ${ ( at( 60 ).yaw * 57.3 ).toFixed( 0 ) } deg)` );
	ok( at( 70 ).tow > at( 60 ).tow * 0.6 && at( 70 ).T < 500, `stop the tug and she carries her way: ${ at( 60 ).tow.toFixed( 2 ) } -> ${ at( 70 ).tow.toFixed( 2 ) } m/s ten seconds on, the line gone slack` );
	// a light launch goes faster on the same pull
	const launch = tow( 'launch', { seconds: 40, script: ( t, bc ) => ( { throttle: Math.min( 1, t / 8 ), steer: helm( bc, 0 ) } ) } );
	ok( launch.log[ 39 ].tow > at( 40 ).tow * 1.5 && launch.finite && launch.resets === 0, `a 26 t launch tows far faster than the barge (${ launch.log[ 39 ].tow.toFixed( 2 ) } m/s)` );
	// a snatch: a slack line yanked taut by a running tug parts a weak line; taking the strain gently never does
	const snatch = tow( 'barge', { length: 24, gap: 8, v0: 6, mbl: 25000, seconds: 15, script: ( t, bc ) => ( { throttle: 1, steer: helm( bc, 0 ) } ) } );
	ok( snatch.line.snapped && snatch.finite && snatch.resets === 0, `snatched taut at speed, a weak line parts (it saw ${ ( ( snatch.line.snapT || 0 ) / 1000 ).toFixed( 0 ) } kN)` );
	const gentle = tow( 'barge', { length: 24, gap: 1, seconds: 30, script: ( t, bc ) => ( { throttle: Math.min( 1, t / 20 ), steer: helm( bc, 0 ) } ) } );
	ok( ! gentle.line.snapped && gentle.peak < TOWLINE.mbl * 0.6 && gentle.log[ 29 ].tow > 0.4, `taking the strain gently, the stock line holds (peak ${ ( gentle.peak / 1000 ).toFixed( 1 ) } kN of ${ TOWLINE.mbl / 1000 })` );
	// full ahead into 12 m of slack on a 20 m line parts the stock line; half ahead it holds; a long line rides it out
	const snatchAt = ( length, throttle ) => tow( 'barge', { length, gap: 12, seconds: 10, script: ( t, bc ) => ( { throttle, steer: helm( bc, 0 ) } ) } );
	const hard = snatchAt( 20, 1 ), half = snatchAt( 20, 0.5 ), long = snatchAt( 40, 1 );
	ok( hard.line.snapped && hard.finite && hard.resets === 0, `full ahead into the slack parts the stock line (${ ( ( hard.line.snapT || 0 ) / 1000 ).toFixed( 0 ) } kN on ${ TOWLINE.mbl / 1000 })` );
	ok( ! half.line.snapped && half.peak > gentle.peak, `half ahead the snatch is hard on the line, but it holds (${ ( half.peak / 1000 ).toFixed( 0 ) } kN)` );
	ok( ! long.line.snapped && long.peak < hard.line.snapT, `a long line is springy: it rides out the same full-ahead snatch (${ ( long.peak / 1000 ).toFixed( 0 ) } kN on 40 m)` );
	const ship = tow( 'freighter', { seconds: 30, script: ( t, bc ) => ( { throttle: t < 20 ? Math.min( 1, t / 8 ) : - 1, steer: helm( bc, 0 ) } ) } );
	ok( ship.finite && ship.resets === 0 && ship.log[ 19 ].tow < at( 20 ).tow, `a 520 t freighter barely gathers way behind the small tug (${ ship.log[ 19 ].tow.toFixed( 2 ) } m/s after 20 s)` );

}
// ---- Water Tug (Phase 1): hulls on the water
{

	// a drifting hull comes to rest; a moored one stays put in the wind
	const b = new Hull2D( VESSEL_TYPES.flat, { x: 0, z: 0 } );
	b.vx = 2;
	for ( let i = 0; i < 120 * 120; i ++ ) b.step( 1 / 120 );
	ok( b.speed < 0.1 && b.isFinite(), `a drifting barge slows to a crawl (${ b.speed.toFixed( 3 ) } m/s after 2 min)` );
	const m = new Hull2D( VESSEL_TYPES.barge, { x: 5, z: 5, yaw: 0.3 } );
	m.moor = { x: 5, z: 5, yaw: 0.3 };
	for ( let i = 0; i < 120 * 60; i ++ ) { m.windX = 900; m.step( 1 / 120 ); }
	ok( Math.hypot( m.x - 5, m.z - 5 ) < 0.5 && Math.abs( m.yaw - 0.3 ) < 0.05, 'her moorings hold a barge in the wind' );
	const a = new Hull2D( VESSEL_TYPES.launch, { x: 0, z: 0 } );
	for ( let i = 0; i < 120 * 60; i ++ ) { a.windX = VESSEL_TYPES.launch.windage; a.step( 1 / 120 ); }
	ok( a.vx > 0.15 && a.vx < 0.7, `a launch adrift makes leeway in the wind (${ ( a.vx * 1.944 ).toFixed( 1 ) } kn in 7 m/s)` );
	// aground: a light boat can be dragged off; it doesn't ride up the beach on its own
	const slope = ( x ) => - 3 + x * 0.25; // the sea floor rising to the east
	const g = new Hull2D( VESSEL_TYPES.launch, { x: 10, z: 0, yaw: Math.PI / 2 } );
	for ( let i = 0; i < 120 * 30; i ++ ) { g.windX = VESSEL_TYPES.launch.windage; g.step( 1 / 120, { groundAt: ( x ) => slope( x ) } ); }
	const stuckX = g.x;
	ok( g.ground > 0 && g.x < 13, `blown onto the shelving shore she grounds (${ g.ground.toFixed( 2 ) } m into the bottom)` );
	for ( let i = 0; i < 120 * 20; i ++ ) { g.addForceAt( - 20000, 0, g.x - 7, g.z ); g.step( 1 / 120, { groundAt: ( x ) => slope( x ) } ); }
	ok( g.x < stuckX - 8 && g.ground === 0, `a tug's pull drags a grounded launch back off into deep water (${ ( stuckX - g.x ).toFixed( 0 ) } m)` );
	// hull contact: the push and where they touch
	const hull = hullOutline( 4, 12 ), tug = hullOutline( 1.55, 4.15 );
	const c = contact( placeOutline( tug, 5, 0, 0, [] ), placeOutline( hull, 0, 0, 0, [] ) );
	ok( c && c.nx > 0.9 && c.depth > 0.4 && c.x > 3 && c.x < 4.5 && Math.abs( c.z ) < 5, 'a tug alongside a barge\'s side: pushed off sideways, touching along the side' );
	ok( contact( placeOutline( tug, 8, 0, 0, [] ), placeOutline( hull, 0, 0, 0, [] ) ) === null, 'clear water between them: no contact' );

}
// ---- Water Tug (Phase 2): harbour jobs
{

	// every zone lies in water deep enough for what comes to it, all over
	const T = new TerrainData();
	const deepest = ( ids ) => Math.max( ...ids.map( ( id ) => VESSEL_TYPES[ id ].draft ) );
	const needs = { pier: deepest( [ 'launch', 'sportfisher', 'trawler' ] ), deep: VESSEL_TYPES.freighter.draft, anchorage: VESSEL_TYPES.freighter.draft };
	const shallow = [];
	for ( const z of Object.values( DOCK_ZONES ) ) {

		const need = ( needs[ z.id ] ?? deepest( [ 'flat', 'barge' ] ) ) + 1;
		const c = Math.cos( z.yaw ), n = Math.sin( z.yaw );
		for ( let i = - 1; i <= 1; i += 0.25 ) for ( let j = - 1; j <= 1; j += 0.25 ) {

			const lx = i * z.hw, lz = j * z.hl;
			if ( - T.heightAt( z.x + lx * c + lz * n, z.z - lx * n + lz * c ) < need ) shallow.push( z.id );

		}

	}

	ok( shallow.length === 0, `every berth, station berth and the anchorage is deep enough for her tow all over${ shallow.length ? ' (shallow: ' + [ ...new Set( shallow ) ].join( ', ' ) + ')' : '' }` );
	ok( HAUL_BERTHS.length === 5 && HAUL_BERTHS.every( ( id ) => DOCK_ZONES[ id ] ), 'barges run between the barge berth and the four inner stations' );
	const D = DOCK_ZONES.deep, dol = dolphinsOf( D );
	ok( dol.length === 3 && dol.every( ( d ) => {

		const c = Math.cos( D.yaw ), n = Math.sin( D.yaw ), dx = d.x - D.x, dz = d.z - D.z;
		const lx = dx * c - dz * n, lz = dx * n + dz * c;
		return lx < - D.hw && lx > - D.hw - 4 && Math.abs( lz ) < D.hl;

	} ) && dolphinsOf( DOCK_ZONES.pier ).length === 0, 'the deepwater berth has three dolphins along one side, just outside it' );

	// delivery: all of her inside a berth, stopped, lined up (either way round)
	const def = VESSEL_TYPES.barge, Z = DOCK_ZONES.barges;
	const hull = ( o ) => ( { x: Z.x, z: Z.z, yaw: Z.yaw, vx: 0, vz: 0, r: 0, ...o } );
	ok( zoneCheck( Z, hull(), def ).ok && zoneCheck( Z, hull( { yaw: Z.yaw + Math.PI } ), def ).ok, 'lying in the berth, stopped and lined up (bow in or bow out): delivered' );
	ok( ! zoneCheck( Z, hull( { vx: STILL_SPEED * 1.5 } ), def ).ok && zoneCheck( Z, hull( { vx: STILL_SPEED * 1.5 } ), def ).inside, 'still moving: not yet' );
	ok( ! zoneCheck( Z, hull( { yaw: Z.yaw + 1.2 } ), def ).aligned, 'across the berth: not lined up' );
	ok( ! zoneCheck( Z, hull( { z: Z.z + Z.hl - 2 } ), def ).inside && zoneCheck( DOCK_ZONES.anchorage, { x: DOCK_ZONES.anchorage.x + 25, z: DOCK_ZONES.anchorage.z, yaw: 1, vx: 0, vz: 0, r: 0 }, VESSEL_TYPES.freighter ).ok, 'half of her out of a berth: not inside; at the anchorage her middle is enough, any heading' );
	// the dock hands: in the berth, lined up and slow, they take her lines (the moorings then stop her)
	const slow = hull( { vx: CATCH_SPEED * 0.9 } ), fast = hull( { vx: CATCH_SPEED * 1.2 } );
	ok( zoneCheck( Z, slow, def ).catchable && ! zoneCheck( Z, slow, def ).ok && ! zoneCheck( Z, fast, def ).catchable && ! zoneCheck( Z, hull( { vx: 0.2, yaw: Z.yaw + 1.2 } ), def ).catchable && ! zoneCheck( Z, hull( { vx: 0.2, z: Z.z + Z.hl - 2 } ), def ).catchable, 'slow, lined up and all inside: the dock hands take her lines (too fast, across the berth or half out: not)' );
	ok( CATCH_SPEED > STILL_SPEED * 2 && CATCH_SPEED < 1, 'they take her at under about 1.6 knots, well above "stopped"' );
	ok( Math.abs( alignError( 0.1, Math.PI ) - 0.1 ) < 1e-9 && Math.abs( alignError( - 3, 3 ) - ( 2 * Math.PI - 6 ) ) < 1e-9, 'heading error either way round' );

	// the pay: knocks and lateness come off it; reputation never below one for a delivery
	const job = { pay: 10000, rep: 4 };
	ok( jobPay( job ) === 10000 && jobPay( job, { knocks: 0.1 } ) === 7500 && jobPay( job, { lateS: 120 } ) === 6000 && jobPay( job, { lateS: 1200 } ) === 4000, 'a 10% dent costs a quarter of the pay; 20% a minute late, never under 40%' );
	ok( jobPay( job, { knocks: 0.1, lateS: 120 } ) === 4500 && jobPay( job, { knocks: 0.5 } ) === 0, 'they stack; a wreck delivered pays nothing' );
	ok( jobRep( job ) === 4 && jobRep( job, { knocks: 0.3, lateS: 90 } ) === 1 && jobRep( { rep: 2 }, { knocks: 0.3 } ) === 1, 'reputation: less for a battered or late tow, never under 1 for a delivery' );

	// the board: one of each kind and enough work she may take, listed first, the same for the same seed
	const a = makeOffers( jobRng( 7 ) ), b = makeOffers( jobRng( 7 ) );
	ok( JOB_KINDS.every( ( k ) => a.some( ( j ) => j.kind === k ) ) && JSON.stringify( a.map( ( j ) => [ j.type, j.zone, j.pay ] ) ) === JSON.stringify( b.map( ( j ) => [ j.type, j.zone, j.pay ] ) ), 'every kind of job on the board, rebuilt the same from a seed' );
	let enough = true, sorted = true, small = true;
	for ( let tier = 1; tier <= 4; tier ++ ) for ( let seed = 1; seed <= 200; seed ++ ) {

		const board = makeOffers( jobRng( seed * 13 + tier ), { tier } ), can = board.map( ( j ) => j.minTier <= tier );
		enough = enough && can.filter( Boolean ).length >= MIN_DOABLE && JOB_KINDS.every( ( k ) => board.some( ( j ) => j.kind === k ) );
		sorted = sorted && ( can.indexOf( false ) === - 1 || can.lastIndexOf( true ) < can.indexOf( false ) );
		small = small && board.length <= 7;

	}

	ok( enough && MIN_DOABLE === 3, 'at every tier the board has at least three jobs she may take, and one of every kind' );
	ok( sorted && small, 'the work she may take is listed first, the bigger work after it; never more than seven offers' );
	let firstOk = true;
	for ( let seed = 1; seed <= 100; seed ++ ) {

		const board = makeOffers( jobRng( seed ), { tier: 1, first: true } ), f = board[ 0 ];
		firstOk = firstOk && f.first && f.kind === 'haul' && f.type === 'flat' && f.minTier === 1 && board.filter( ( j ) => j.first ).length === 1 && board.filter( ( j ) => j.minTier === 1 ).length >= MIN_DOABLE;

	}

	ok( firstOk && ! makeOffers( jobRng( 5 ), { tier: 1 } ).some( ( j ) => j.first ), 'a new captain: the board opens with a deck-barge haul marked as a first job (and only then)' );
	// a boat aground: only in the Coastal Waters, and on a shoal the game found (else she is adrift, and paid as that)
	let groundOk = true, ag = null;
	for ( let seed = 1; seed <= 400; seed ++ ) {

		const j = makeJob( 'rescue', jobRng( seed ), { tier: 3 } );
		groundOk = groundOk && ( ! j.start.aground || j.minTier === 1 );
		if ( j.start.aground && ! ag ) ag = j;

	}

	const onShoal = groundAt( JSON.parse( JSON.stringify( ag ) ), { x: ag.start.x + 30, z: ag.start.z, yaw: 1 } ), noShoal = groundAt( JSON.parse( JSON.stringify( ag ) ), null );
	ok( groundOk && ag, 'a boat aground only in the Coastal Waters (further out there is no shoal for her)' );
	ok( onShoal.start.shoal && onShoal.start.x === ag.start.x + 30 && Math.abs( onShoal.dist - Math.hypot( onShoal.start.x - DOCK_ZONES.pier.x, onShoal.start.z - DOCK_ZONES.pier.z ) ) < 1e-6 && onShoal.title === ag.title, 'on her shoal: moved there, her distance from it' );
	ok( ! noShoal.start.aground && noShoal.trouble === 'adrift' && noShoal.title === 'Rescue a boat adrift' && noShoal.pay < ag.pay, 'no shoal near her: a boat adrift, paid as one' );
	// the way by water: hauls are paid and timed by the way round the island, not the straight line across it
	const straight = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );
	const routeKeys = Object.keys( SEA_ROUTES );
	ok( routeKeys.length === Object.keys( DOCK_ZONES ).length * ( Object.keys( DOCK_ZONES ).length - 1 ) / 2 && routeKeys.every( ( k ) => {

		const [ a, b ] = k.split( '>' ).map( ( id ) => DOCK_ZONES[ id ] );
		return a && b && SEA_ROUTES[ k ] >= straight( a, b ) - 5 && SEA_ROUTES[ k ] < straight( a, b ) * 2.5;

	} ), 'a sea route between every two dock zones, never shorter than the straight line' );
	const BE = seaDist( DOCK_ZONES.barges, DOCK_ZONES.east );
	ok( BE === seaDist( DOCK_ZONES.east, DOCK_ZONES.barges ) && BE > straight( DOCK_ZONES.barges, DOCK_ZONES.east ) * 1.6 && seaDist( DOCK_ZONES.pier, DOCK_ZONES.pier ) === 0, 'the barge berth to Eastwind goes round the island: well over half as far again as the straight line, either way' );
	let haulSea = true;
	for ( let seed = 1; seed <= 200; seed ++ ) {

		const j = makeJob( 'haul', jobRng( seed ), { tier: 4 } );
		haulSea = haulSea && j.dist === seaDist( DOCK_ZONES[ j.from ], DOCK_ZONES[ j.zone ] );

	}

	ok( haulSea, 'every haul is as long as its way by water' );
	let laneWet = true, laneLegs = true;
	const wet = ( x, z, need ) => - T.heightAt( x, z ) >= need;
	for ( const [ k, pts ] of Object.entries( SEA_LANES ) ) {

		const [ a, b ] = k.split( '>' ).map( ( id ) => DOCK_ZONES[ id ] );
		const all = [ a, ...pts.map( ( [ x, z ] ) => ( { x, z } ) ), b ];
		laneWet = laneWet && pts.every( ( [ x, z ] ) => wet( x, z, 3 ) );
		for ( let i = 1; i < all.length - 2; i ++ ) for ( let s = 0; s <= 20; s ++ ) laneLegs = laneLegs && wet( all[ i ].x + ( all[ i + 1 ].x - all[ i ].x ) * s / 20, all[ i ].z + ( all[ i + 1 ].z - all[ i ].z ) * s / 20, 2.5 );

	}

	const into = lanesInto( 'east' );
	ok( laneWet && laneLegs && Object.keys( SEA_LANES ).includes( 'barges>east' ), 'the turning points of the ways round lie in open water, and so do the legs between them' );
	ok( into.length > 0 && into.every( ( c ) => c.rest >= straight( c, DOCK_ZONES.east ) - 1e-6 ) && lanesInto( 'east' ) === into, 'the lanes into a zone: each turning point knows how far it is from there by its lane' );
	let good = true;
	for ( let seed = 1; seed <= 300; seed ++ ) {

		const r = jobRng( seed );
		const hj = makeJob( 'haul', r ), rj = makeJob( 'rescue', r, { tier: 2 } ), pj = makeJob( 'pilot', r );
		const rd = Math.hypot( rj.start.x - HARBOUR.x, rj.start.z - HARBOUR.z ), band = RESCUE_BANDS[ rj.minTier ];
		good = good && hj.from !== hj.zone && HAUL_BERTHS.includes( hj.from ) && HAUL_BERTHS.includes( hj.zone ) && hj.pay > 0 && hj.timeS > 180
			&& rj.zone === 'pier' && rj.start.z > HARBOUR.z && band && rd > band.r0 - 1 && rd < band.r1 + 1 && rj.pay > 0 && ( rj.trouble !== 'leaking' || rj.start.leakS > rj.timeS )
			&& pj.minTier === 3 && [ pj.from, pj.zone ].sort().join() === 'anchorage,deep' && pj.type === 'freighter';

	}

	ok( good, 'over 300 boards: barges go between two different berths, rescues lie out to sea and come to the pier (a leaking boat lasts past the time allowed), piloting needs a Heavy Azimuth' );
	const pr = jobRng( 3 ), flat = [], cont = [];
	for ( let i = 0; i < 200; i ++ ) {

		const j = makeJob( 'haul', pr );
		( j.type === 'barge' ? cont : flat ).push( j.pay / ( j.cleanS / 60 ) );

	}

	ok( flat.length && cont.length && Math.min( ...cont ) > Math.max( ...flat ) * 1.4, 'loaded container barges pay more a minute than empty deck barges' );

	// the career in the save
	const mem = new Map();
	const store = { getItem: ( k ) => mem.get( k ) ?? null, setItem: ( k, v ) => mem.set( k, v ) };
	const st = new GameState( store );
	st.jobDone( 'haul', 9000, 4 );
	st.jobDone( 'rescue', 5000, 5 );
	st.jobFailed( 2 );
	const back = new GameState( store );
	back.load();
	ok( st.money === 14000 && st.earned === 14000 && st.career.rep === 7 && st.career.jobs === 2 && st.career.failed === 1 && back.career.byKind.rescue === 1 && back.career.rep === 7 && back.money === 14000, 'jobs pay into the money and the lifetime total; reputation and jobs done are saved' );
	st.jobFailed( 50 );
	const old = new GameState( null );
	old.fromJSON( { v: 1, money: 5 } );
	ok( st.career.rep === 0 && old.career.rep === 0 && old.career.jobs === 0, 'reputation never goes below none; a save from before the jobs starts with none' );

}

// ---- Water Tug (Phase 3): the four tug tiers, the refit, ranks and the job grades
{

	// the tiers: each bigger, stronger, dearer, later
	ok( TUG_TIERS.length === 4 && TUG_TIERS.every( ( id, i ) => BOATS[ id ] && tugOf( id ).tier === i + 1 ), 'four tug tiers, smallest first' );
	ok( TUG_TIERS.map( ( id ) => BOATS[ id ].name ).join() === 'Harbor Skiff,Coastal Utility,Heavy Azimuth,Ocean Salvage', 'the Harbor Skiff, the Coastal Utility, the Heavy Azimuth and the Ocean Salvage tug' );
	const rising = ( f ) => TUG_TIERS.every( ( id, i ) => i === 0 || f( TUG_TIERS[ i ] ) > f( TUG_TIERS[ i - 1 ] ) );
	ok( rising( ( id ) => BOATS[ id ].price ) && rising( ( id ) => tugOf( id ).rank ) && rising( ( id ) => tugOf( id ).pull ) && rising( ( id ) => tugOf( id ).line ) && rising( ( id ) => tugOf( id ).mass ), 'each tier: dearer, a higher rank, more pull, a stronger line, a heavier hull' );
	ok( TUG_TIERS.every( ( id ) => TOWLINE.mbl * tugOf( id ).line > tugOf( id ).pull * 1000 * 1.2 ), 'every tug\'s stock line holds more than her stock bollard pull' );
	ok( tugOf( 'trawler' ).azimuth && TUG_TIERS.filter( ( id ) => tugOf( id ).azimuth ).length === 1 && tugOf( 'sportfisher' ) === tugOf( 'lobster' ), 'the Heavy Azimuth has the Z-drive; a boat that isn\'t a tug is rated as a skiff' );
	ok( tierName( 1 ) === 'Harbor Skiff' && tierName( 4 ) === 'Ocean Salvage', 'tier names' );

	// the skiff is the Phase 2 tug, unchanged
	const sk = applyBoat( gearStats( defaultUpgrades() ), 'lobster' );
	ok( sk.tier === 1 && sk.pullN === 26000 && sk.pitch === 16 && sk.lineMul === 1 && sk.power === 1 && tugHandling( 'lobster' ) === null, 'the Harbor Skiff with stock gear is the tug as before: 26 kN, a 6 t line' );

	// the refit: the engine is bollard pull, the winch cable the line, each fitted to one tug
	ok( UPGRADES.winch && UPGRADES.winch.cat === 'boat' && isBoatTrack( 'winch' ) && UPGRADES.winch.levels.every( ( l, i ) => i === 0 || l.lineMul > UPGRADES.winch.levels[ i - 1 ].lineMul ), 'a winch cable track on the Refit tab, fitted to each tug' );
	ok( [ 'engine', 'winch', 'armor', 'fuel', 'pumps' ].every( ( k ) => UPGRADES[ k ].cat === 'boat' ) && Object.entries( UPGRADES ).filter( ( [ , t ] ) => t.cat === 'boat' ).length === 5, 'the Refit tab: engine power, winch cable, hull armour, fuel capacity, damage control' );
	ok( ! /reactive|battleship|racing|hydrofoil|gas turbine/i.test( JSON.stringify( [ UPGRADES.engine, UPGRADES.armor ] ) ), 'tug names for the engine and armour levels' );
	const up = defaultUpgrades();
	up.engine = 3;
	up.winch = 2;
	const az = applyBoat( gearStats( up ), 'trawler' );
	ok( az.tier === 3 && az.azimuth && az.lineMul === tugOf( 'trawler' ).line * UPGRADES.winch.levels[ 2 ].lineMul && az.pullN > tugOf( 'trawler' ).pull * 1000 * 1.5, 'her refit: the winch cable multiplies her line, the engine her pull' );
	ok( az.pitch / tugOf( 'trawler' ).pitch < Math.sqrt( az.pullN / ( tugOf( 'trawler' ).pull * 1000 ) ), 'a tug\'s engine is for pulling: it adds more pull than speed' );
	const h = tugHandling( 'ship' );
	ok( h && h.mass === tugOf( 'ship' ).mass && h.disc > 9 && ! h.azimuth, 'a big tug handles heavy, with a big propeller' );

	// ranks: reputation is the career's experience
	ok( RANKS.length === 6 && RANKS.every( ( r, i ) => i === 0 || r.rep > RANKS[ i - 1 ].rep ), 'six ranks' );
	ok( RANKS.map( ( r ) => r.rep ).join() === '0,20,110,250,425,700', 'Water Tug economy pass: ranks at 0, 20, 110, 250, 425 and 700 reputation' );
	ok( rankOf( 0 ).title === 'Deckhand' && rankOf( 20 ).title === 'Mate' && rankOf( 109 ).index === 1 && Math.abs( rankOf( 65 ).progress - 0.5 ) < 1e-9 && rankOf( 9999 ).next === null && rankOf( 9999 ).progress === 1, 'ranks by reputation, with the way to the next' );
	ok( tugsOpenedAt( 1 ).join() === 'Coastal Utility' && tugsOpenedAt( 0 ).length === 0, 'a promotion opens the next tug' );

	// the shipyard: the rank, then the money
	const st = new GameState( null );
	st.money = 10e6;
	ok( tugLock( st, 'workboat' ).rank && st.buyBoat( 'workboat' ) === null, 'a Deckhand can\'t buy a Coastal Utility, whatever the money' );
	st.career.rep = RANKS[ 1 ].rep;
	ok( tugLock( st, 'workboat' ).ok && tugLock( st, 'trawler' ).rank && st.buyBoat( 'workboat' ) && st.stats.tier === 2, 'a Mate can: she is in use, rated tier 2' );
	st.money = 0;
	st.career.rep = RANKS[ 2 ].rep;
	ok( tugLock( st, 'trawler' ).money && ! tugLock( st, 'trawler' ).rank && tugLock( st, 'workboat' ).why === 'Yours' && ! tugLock( st, 'oldboat' ).ok, 'a Skipper still needs the money; an owned tug isn\'t sold twice; the old boats aren\'t for sale' );

	// the job grades: what each tier may take
	const grades = { haul: new Set(), rescue: new Set(), pilot: new Set(), salvage: new Set() };
	let doable = true, salvageOk = true;
	for ( let seed = 1; seed <= 300; seed ++ ) {

		const board = makeOffers( jobRng( seed ), { tier: 1 } );
		doable = doable && board.some( ( j ) => j.minTier === 1 );
		for ( const j of [ ...board, ...makeOffers( jobRng( seed ), { tier: 4 } ) ] ) grades[ j.kind ].add( j.kind === 'haul' ? `${ j.type }:${ j.minTier }` : j.minTier );
		const sj = makeJob( 'salvage', jobRng( seed ), { tier: 4 } ), rd = Math.hypot( sj.start.x - HARBOUR.x, sj.start.z - HARBOUR.z );
		salvageOk = salvageOk && sj.type === 'freighter' && sj.zone === 'anchorage' && rd > SALVAGE_BAND.r0 - 1 && rd < SALVAGE_BAND.r1 + 1 && dangerZoneAt( sj.start.x, sj.start.z ).tier === 3 && sj.pay > 18000 && ( ! sj.start.leakS || sj.start.leakS > sj.timeS );

	}

	ok( [ ...grades.haul ].sort().join() === 'barge:2,barge:3,barge:4,flat:1' && [ ...grades.rescue ].sort().join() === '1,2,3' && [ ...grades.pilot ].join() === '3' && [ ...grades.salvage ].join() === '4', 'deck barges and near rescues for a skiff, container barges and Open Sea rescues for a Coastal Utility, piloting, long hauls and Deep Water rescues for a Heavy Azimuth, ocean salvage and far hauls for the Ocean Salvage tug' );
	ok( doable, 'a skiff\'s board always has work she is rated for' );
	ok( salvageOk, 'ocean salvage: a freighter out in the Deep Water, to the outer anchorage, for the best pay (a sinking one lasts past the time allowed)' );
	ok( JOB_KINDS.every( ( k ) => k in new GameState( null ).career.byKind ), 'the career counts every kind of job' );

	// the real hull: each tier's top speed is what the shipyard says, and the Z-drive turns on the spot
	const REAL = new BoatModel();
	const run = ( id, script, seconds, az = null ) => {

		const def = BOATS[ id ], g = applyBoat( gearStats( defaultUpgrades() ), id );
		const q = { latency: 0.05, cpuValid: true, version: 0, resultTime: 0, cpu: new Float32Array( 512 ), resultInputs: new Float32Array( 512 ), count: 0,
			allocate( n, k ) { const s = this.count; this.count += k; return s; }, setPoint( i, x, z ) { this.resultInputs[ i * 4 ] = x; this.resultInputs[ i * 4 + 1 ] = z; } };
		const bc = new BoatController( { model: REAL, query: q, terrain: { heightAt: () => - 50 }, colliders: {} } );
		bc.contacts = () => {};
		bc.position.set( 0, 0, 0 );
		bc.quaternion.identity();
		bc.moored = false;
		bc.driven = true;
		if ( def.length ) bc.setHull( { length: def.length, beam: def.beam } );
		bc.maxThrust = g.pullN;
		bc.pitchSpeed = g.pitch;
		bc.reverseFactor = g.azimuth ? 0.85 : 0.45;
		bc.rudderLift *= def.rudderMul || 1;
		bc.handling = tugHandling( id );
		if ( az !== null ) bc.handling = { ...bc.handling, azimuth: az };
		let t = 0, top = 0, yaw = 0, last = 0, resets = 0;
		const reset = bc.reset.bind( bc );
		bc.reset = () => { resets ++; reset(); };
		for ( let i = 0; i < seconds * 60; i ++ ) {

			q.version ++;
			q.resultTime = t;
			bc.queueQueries();
			const c = script( t );
			bc.setInput( c.throttle, c.steer || 0, 1 / 60 );
			bc.update( 1 / 60 );
			t += 1 / 60;
			top = Math.max( top, Math.hypot( bc.velocity.x, bc.velocity.z ) );
			const f = new Vector3( 0, 0, 1 ).applyQuaternion( bc.quaternion ), hd = Math.atan2( f.x, f.z );
			let d = hd - last;
			if ( d > Math.PI ) d -= 2 * Math.PI;
			if ( d < - Math.PI ) d += 2 * Math.PI;
			yaw += d;
			last = hd;

		}

		return { top: top * 1.944, turned: Math.abs( yaw ) * 180 / Math.PI, moved: Math.hypot( bc.position.x, bc.position.z ), resets };

	};
	const tops = TUG_TIERS.map( ( id ) => run( id, () => ( { throttle: 1 } ), 50 ) );
	ok( tops.every( ( r, i ) => r.resets === 0 && Math.abs( r.top - tugOf( TUG_TIERS[ i ] ).speedKn ) < 1.5 ), `top speeds as the shipyard says: ${ tops.map( ( r ) => r.top.toFixed( 1 ) ).join( ' / ' ) } kn` );
	const turn = ( id, az = null ) => run( id, () => ( { throttle: 0.5, steer: 1 } ), 12, az );
	const zd = turn( 'trawler' ), rd = turn( 'trawler', false ), sk2 = turn( 'lobster' ), os = turn( 'ship' );
	ok( zd.turned > rd.turned * 2.5 && zd.turned > sk2.turned && zd.moved < sk2.moved, `the Z-drive turns nearly on the spot: ${ zd.turned.toFixed( 0 ) }° in 12 s over ${ zd.moved.toFixed( 0 ) } m (on a rudder ${ rd.turned.toFixed( 0 ) }°; the skiff ${ sk2.turned.toFixed( 0 ) }° over ${ sk2.moved.toFixed( 0 ) } m)` );
	ok( zd.turned < 400 && os.turned > 60 && os.turned < sk2.turned, `nothing spins like a top, and the big tug still answers her wheel (${ os.turned.toFixed( 0 ) }°)` );

}
// ---- Water Tug: the economy pass (pay by the minute and the grade, fuel that matters, failure that costs, the best refits for the top ranks)
{

	// the pay: each grade's rate a clean minute (times the difficulty), the same whatever the kind of job
	let parity = true, lateOk = true, outOk = true;
	const bestBy = [ null, {}, {}, {}, {} ];
	for ( let tier = 1; tier <= 4; tier ++ ) for ( let seed = 1; seed <= 200; seed ++ ) {

		let best = null;
		for ( const j of makeOffers( jobRng( seed * 7 + tier ), { tier } ) ) {

			const rate = j.pay / ( j.cleanS / 60 ) / GRADE_RATE[ j.minTier ];
			parity = parity && rate > 0.97 && rate < 1.23;
			const t = jobTime( j );
			lateOk = lateOk && j.timeS > ( j.kind === 'rescue' || j.kind === 'salvage' ? t.total : t.tow + t.berth ) * 1.5;
			outOk = outOk && ( j.kind === 'rescue' || j.kind === 'salvage' ? t.out > 0 : true );
			if ( j.minTier <= tier && ( ! best || j.pay / j.cleanS > best.pay / best.cleanS ) ) best = j;

		}

		bestBy[ tier ][ best.kind ] = ( bestBy[ tier ][ best.kind ] || 0 ) + 1;

	}

	ok( parity, 'every job pays its grade\'s rate a clean minute ($700 / $1,150 / $1,700 / $2,100), up to a fifth more for a hard one' );
	ok( GRADE_RATE.every( ( r, i ) => i < 2 || r > GRADE_RATE[ i - 1 ] ), 'each grade pays more a minute than the one below' );
	ok( lateOk && outOk, 'the clock: half as long again as a clean run; for a rescue or salvage it counts the run out there too' );
	ok( [ 1, 2, 3, 4 ].every( ( t ) => Object.keys( bestBy[ t ] ).length >= 2 ), `no one job is always the best on a board: ${ bestBy.slice( 1 ).map( ( b ) => JSON.stringify( b ) ).join( ' | ' ) }` );
	ok( Math.abs( towSpeed( 1, 'flat' ) - 8.9 * 0.5144 * 0.85 ) < 1e-9 && towSpeed( 4, 'freighter' ) > towSpeed( 3, 'freighter' ) && towSpeed( 2, 'barge' ) > towSpeed( 1, 'barge' ), 'tow speeds: each tier tows faster' );

	// fuel: about a tenth of the pay for a tug on work of her own grade; a big tug on a small job burns more of it
	const share = ( tier, grade ) => {

		const pw = applyBoat( gearStats( defaultUpgrades() ), TUG_TIERS[ tier - 1 ] ).power;
		const r = jobRng( 11 ), out = [];
		for ( let i = 0; i < 300 && out.length < 40; i ++ ) {

			for ( const j of makeOffers( r, { tier } ) ) if ( j.minTier === grade ) out.push( fuelBurn( 0.8, pw ) * j.cleanS * FUEL_PRICE / j.pay );

		}

		return out.reduce( ( a, b ) => a + b, 0 ) / out.length;

	};
	const own = [ 1, 2, 3, 4 ].map( ( t ) => share( t, t ) );
	ok( own.every( ( f ) => f > 0.08 && f < 0.16 ), `fuel is about a tenth of the pay at her own grade: ${ own.map( ( f ) => ( f * 100 ).toFixed( 1 ) + '%' ).join( ' / ' ) }` );
	ok( share( 4, 1 ) > own[ 3 ] * 2, 'the Ocean Salvage tug on a deck barge burns a good part of the pay' );

	// the far stations: Midway out on the Open Sea, three more across the Deep Water
	ok( LONG_BERTHS.every( ( id ) => DOCK_ZONES[ id ] && dangerZoneAt( DOCK_ZONES[ id ].x, DOCK_ZONES[ id ].z ).tier === 2 ) && FAR_BERTHS.length === 3 && FAR_BERTHS.every( ( id ) => DOCK_ZONES[ id ] && dangerZoneAt( DOCK_ZONES[ id ].x, DOCK_ZONES[ id ].z ).tier === 3 ), 'Midway on the Open Sea; Southern Cross, Eastmost and Westmost in the Deep Water' );
	const longs = [];
	for ( let seed = 1; seed <= 200; seed ++ ) longs.push( makeJob( 'haul', jobRng( seed ), { tier: 4 } ) );
	ok( longs.some( ( j ) => j.route === 'long' && j.minTier === 3 ) && longs.some( ( j ) => j.route === 'far' && j.minTier === 4 ) && longs.filter( ( j ) => j.route === 'long' || j.route === 'far' ).every( ( j ) => [ j.from, j.zone ].some( ( id ) => [ ...LONG_BERTHS, ...FAR_BERTHS ].includes( id ) ) && j.title.startsWith( 'Long haul' ) ), 'long hauls (a Heavy Azimuth) and far hauls (the Ocean Salvage tug) run to and from the outer stations' );

	// failure costs: a fee to the owner and reputation
	const fj = { pay: 10000, rep: 8 };
	ok( failCost( fj ).fee === 1500 && failCost( fj ).rep === 4 && failCost( fj, true ).fee === 2500 && failCost( fj, true ).rep === 8, 'giving a job up: 15% of the pay and half its reputation; losing her: 25% and all of it' );
	ok( failCost( { pay: 1000, rep: 1 } ).rep === 2 && failCost( { pay: 1000, rep: 1 }, true ).rep === 3, 'never less than 2 (given up) or 3 (lost) reputation' );
	const fs = new GameState( null );
	fs.money = 1000;
	fs.career.rep = 10;
	ok( fs.jobFailed( 4, 1500 ) === 1000 && fs.money === 0 && fs.career.rep === 6 && fs.career.failed === 1, 'the fee takes what money there is, never below none' );

	// the tow-in: a flat fee by the tug's tier, not a fifth of the money
	const { TOW_IN_FEE } = await import( '../src/game/tug/TugOps.js' );
	ok( TOW_IN_FEE.length === 5 && TOW_IN_FEE.every( ( f, i ) => i < 2 || f > TOW_IN_FEE[ i - 1 ] ) && TOW_IN_FEE[ 4 ] <= 15000, 'a tow home costs a flat fee that rises with the tug ($2,000 to $15,000)' );
	ok( ! /money \* 0\.2|0\.2 \* s\.money/.test( readFileSync( new URL( '../src/game/tug/TugOps.js', import.meta.url ), 'utf8' ) ), 'no longer a fifth of the money' );

	// the top two ranks open the best refits
	ok( [ 'engine', 'winch', 'armor', 'fuel', 'pumps' ].every( ( k ) => { const l = UPGRADES[ k ].levels; return l[ l.length - 2 ].rank === 4 && l[ l.length - 1 ].rank === 5 && l.slice( 0, - 2 ).every( ( x ) => ! x.rank ); } ), 'the top two levels of every refit need a Harbour Pilot and a Salvage Master' );
	ok( refitsOpenedAt( 4 ).length === 5 && refitsOpenedAt( 5 ).length === 5 && refitsOpenedAt( 3 ).length === 0 && refitsOpenedAt( 0 ).length === 0, 'Harbour Pilot opens five refits, Salvage Master five more' );
	const rs = new GameState( null );
	rs.money = 10e6;
	rs.career.rep = RANKS[ 3 ].rep;
	for ( let i = 0; i < 4; i ++ ) rs.buy( 'engine' );
	const atTop = rs.upgrades.engine, lock = refitLock( rs, 'engine', UPGRADES.engine.levels[ atTop + 1 ] );
	ok( atTop === UPGRADES.engine.levels.length - 3 && lock.rank && /Harbour Pilot/.test( lock.why ) && rs.buy( 'engine' ) === null, 'a Tug Master can fit all but the best two engines: the next one needs a Harbour Pilot' );
	rs.career.rep = RANKS[ 4 ].rep;
	ok( rs.buy( 'engine' ) && refitLock( rs, 'engine', UPGRADES.engine.levels[ rs.upgrades.engine + 1 ] ).rank && rs.buy( 'engine' ) === null, 'a Harbour Pilot fits the next; the best needs a Salvage Master' );
	rs.career.rep = RANKS[ 5 ].rep;
	ok( rs.buy( 'engine' ) && ! refitLock( rs, 'engine', null ).ok && rs.upgrades.engine === UPGRADES.engine.levels.length - 1, 'a Salvage Master fits the best' );

	// a save from before the economy pass: the same rank, three times the fuel, migrated once
	ok( carryRep( 0 ) === 0 && carryRep( 10 ) === RANKS[ 1 ].rep && carryRep( 30 ) === RANKS[ 2 ].rep && carryRep( 160 ) === RANKS[ 5 ].rep && carryRep( 20 ) === 65, 'old reputation onto the new ranks' );
	let sameRank = true;
	const OLD = [ 0, 10, 30, 60, 100, 160 ];
	for ( let o = 0; o <= 400; o ++ ) sameRank = sameRank && rankOf( carryRep( o ) ).index === OLD.filter( ( r ) => o >= r ).length - 1 && ( o === 0 || carryRep( o ) >= carryRep( o - 1 ) );
	ok( sameRank, 'every old reputation keeps its rank, in order' );
	const mm = new Map();
	const ms = { getItem: ( k ) => mm.get( k ) ?? null, setItem: ( k, v ) => mm.set( k, v ) };
	mm.set( 'watertug.save.v1', JSON.stringify( { v: 1, money: 500, fuel: 30, career: { rep: 30, jobs: 9, failed: 0, jobPay: 50000, byKind: { haul: 9 } } } ) );
	const mg = new GameState( ms );
	ok( mg.load() && mg.fuel === 90 && mg.career.rep === RANKS[ 2 ].rep && rankOf( mg.career.rep ).title === 'Skipper' && mg.career.jobs === 9, 'an old save: three times the fuel, and a Skipper stays a Skipper' );
	mg.save();
	const mg2 = new GameState( ms );
	ok( mg2.load() && mg2.fuel === 90 && mg2.career.rep === RANKS[ 2 ].rep && JSON.parse( mm.get( 'watertug.save.v1' ) ).econ === 2, 'and only once: saved again, it loads the same' );

	// fish and treasure: a side line beside the towing
	ok( TIERS.legendary.max < 8000 && TIERS.common.max <= 150 && FISH_IDS.every( ( id ) => FISH[ id ].value[ 1 ] < 20000 ), 'the best fish sells for under $8,000' );
	ok( LOOT[ 3 ].cash[ 1 ] <= 12000 && LOOT[ 1 ].cash[ 1 ] <= 500, 'a deep wreck\'s chest holds at most $12,000' );

}
console.log( `value check ${ value }` );
console.log( fails ? `${ fails } FAILED` : 'all passed' );
process.exit( fails ? 1 : 0 );
