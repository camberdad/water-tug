import { STATIONS } from '../Harbours.js';
import { HARBOUR } from '../DangerZones.js';
import { VESSEL_TYPES } from './VesselTypes.js';

// Water Tug, Phase 2: harbour jobs. Plain data and pure functions (the node tests read them; JobBoard.js runs
// them in the game).
//
//   Barge hauling      a moored barge from one berth to another (the barge berth in the harbour, the sea
//                      stations). Container barges are heavier; the long hauls go out to Midway Station and the
//                      far outposts.
//   Rescue & salvage   a boat broken down out on the water: drifting, leaking (she sinks if you are too slow) or
//                      aground (pull her off first). Tow her to the pier berth. The further out, the bigger the tug.
//   Harbour piloting   a coastal freighter with no engine: from the outer anchorage into the deepwater berth
//                      (stopped between the dolphins, lying along them), or back out.
//   Ocean salvage      (Phase 3) a dead freighter far out in the Deep Water, drifting or sinking: bring her in to
//                      the outer anchorage.
//
// Phase 3: each job has a grade, the tug tier it needs (minTier: BoatCatalog TUG_TIERS). A bigger tug can do all
// the smaller work. Your rank (Career.js) opens the bigger tugs.
//
//   grade 1 (Harbor Skiff)      deck barges between the inner berths, rescues in the Coastal Waters
//   grade 2 (Coastal Utility)   container barges between the inner berths, rescues in the Open Sea
//   grade 3 (Heavy Azimuth)     harbour piloting, long hauls to and from Midway, rescues in the Deep Water
//   grade 4 (Ocean Salvage)     ocean salvage, hauls to and from the far outposts
//
// The pay (the economy pass) is the time a tug of the job's grade needs to do it cleanly (out to her, making fast,
// the tow, berthing her: jobTime) at the grade's rate per minute, times the job's difficulty. So every kind of
// job at a grade pays about the same per minute, a higher grade pays more, and work below your tug's grade pays
// less per minute than work at it: a bigger tug does it faster, but not that much faster. Reputation follows the
// same time, and so does the clock (the time allowed is about 1.7 times a clean run).
//
// A job is delivered when the tow lies inside the destination zone (all of her for a berth), nearly stopped
// and, for a berth, lined up with it, for a few seconds. Bring her in lined up and slow and the dock hands take
// her lines (CATCH_SPEED), which stops her. The pay drops with every knock she takes (the
// collision penalty) and for every minute past the time allowed; a tow that sinks fails the job.

export const HOLD_S = 4; // s she must lie still in the zone
export const STILL_SPEED = 0.35; // m/s: "stopped" (and turning under ~1.7 deg/s)
// m/s (about 1.6 kn): in the zone, lined up and slower than this, she is caught: the dock hands take her lines (the
// anchorage: she lets go her anchor) and the moorings hold her still against the wind. A breeze alone drifts a
// launch at ~0.9 m/s, so without them "stopped" meant holding her against it with the tug
export const CATCH_SPEED = 0.8;
export const LATE_PER_MIN = 0.2; // pay lost per minute late...
export const LATE_FLOOR = 0.4; // ...down to this much of it
export const KNOCK_PENALTY = 2.5; // pay lost per unit of knock damage (integrity 0..1): a 10% dent costs 25%
export const JOB_KINDS = [ 'haul', 'rescue', 'pilot', 'salvage' ];
export const OUT_THERE = new Set( [ 'rescue', 'salvage' ] ); // found out on the water: the clock starts when you take the job (else when you make fast)
export const KIND_NAMES = { haul: 'Barge hauling', rescue: 'Rescue & salvage', pilot: 'Harbour piloting', salvage: 'Ocean salvage' };

// ---- dock zones: rectangles on the water, { x, z } centre, yaw (the zone's length runs along (sin yaw, cos yaw)),
// half width hw (across) and half length hl (along), align: the heading tolerance (rad; either way round), 0 = any
const station = ( id, side, label ) => {

	const s = STATIONS.find( ( t ) => t.id === id );
	const yaw = Math.atan2( - s.x, 150 - s.z ); // the platform faces the island (Harbours.buildStations)
	const c = Math.cos( yaw ), n = Math.sin( yaw ), off = 15 * side;
	return { id, name: s.name, label, x: s.x + off * c, z: s.z - off * n, yaw, hw: 7, hl: 16, align: 0.45, kind: 'station' };

};

export const DOCK_ZONES = {
	pier: { id: 'pier', name: 'the pier berth', label: 'Pier berth', x: 36, z: 50, yaw: 0, hw: 5, hl: 9, align: 0.4, kind: 'berth' },
	barges: { id: 'barges', name: 'the barge berth', label: 'Barge berth', x: 100, z: 90, yaw: 0, hw: 7, hl: 16, align: 0.5, kind: 'berth' },
	deep: { id: 'deep', name: 'the deepwater berth', label: 'Deepwater berth', x: - 10, z: 150, yaw: 0.25, hw: 7.5, hl: 24, align: 0.26, kind: 'berth', dolphins: true },
	anchorage: { id: 'anchorage', name: 'the outer anchorage', label: 'Outer anchorage', x: 60, z: 330, yaw: 0, hw: 30, hl: 40, align: 0, kind: 'anchorage' },
	west: station( 'west', - 1, 'Westpoint' ),
	east: station( 'east', 1, 'Eastwind' ),
	southwest: station( 'southwest', - 1, 'Southreach' ),
	southeast: station( 'southeast', 1, 'Coral Light' ),
	// the long hauls (grade 3: Midway, out in the Open Sea; grade 4: the outposts in the Deep Water)
	midway: station( 'midway', 1, 'Midway' ),
	south: station( 'south', - 1, 'Southern Cross' ),
	'far-east': station( 'far-east', 1, 'Eastmost' ),
	'far-west': station( 'far-west', - 1, 'Westmost' ),
};

export const HAUL_BERTHS = [ 'barges', 'west', 'east', 'southwest', 'southeast' ]; // the inner berths
export const LONG_BERTHS = [ 'midway' ]; // grade 3
export const FAR_BERTHS = [ 'south', 'far-east', 'far-west' ]; // grade 4

// the dolphins along the deepwater berth's side (world { x, z }): three breasting dolphins a ship lies against
export function dolphinsOf( zone ) {

	if ( ! zone.dolphins ) return [];
	const c = Math.cos( zone.yaw ), n = Math.sin( zone.yaw ), lx = - ( zone.hw + 2.2 );
	return [ - 0.66, 0, 0.66 ].map( ( k ) => {

		const lz = k * zone.hl;
		return { x: zone.x + lx * c + lz * n, z: zone.z - lx * n + lz * c };

	} );

}

// a world point in the zone's frame: { lx (across), lz (along) }
export function toZone( zone, x, z ) {

	const c = Math.cos( zone.yaw ), n = Math.sin( zone.yaw ), dx = x - zone.x, dz = z - zone.z;
	return { lx: dx * c - dz * n, lz: dx * n + dz * c };

}

export function inZone( zone, x, z, margin = 0 ) {

	const p = toZone( zone, x, z );
	return Math.abs( p.lx ) <= zone.hw - margin && Math.abs( p.lz ) <= zone.hl - margin;

}

// the smallest angle between headings a and b, either way round (a berth doesn't mind which end is in)
export function alignError( a, b ) {

	const d = Math.abs( Math.atan2( Math.sin( a - b ), Math.cos( a - b ) ) );
	return Math.min( d, Math.PI - d );

}

// is the vessel (a Hull2D, its type def) delivered to the zone? { inside, still, aligned, ok }. In a berth all of
// her must be inside (bow, stern and her middle); at an anchorage her middle is enough.
export function zoneCheck( zone, body, def ) {

	const half = def.length * 0.42, fx = Math.sin( body.yaw ), fz = Math.cos( body.yaw );
	const inside = zone.kind === 'anchorage'
		? inZone( zone, body.x, body.z )
		: inZone( zone, body.x, body.z ) && inZone( zone, body.x + fx * half, body.z + fz * half ) && inZone( zone, body.x - fx * half, body.z - fz * half );
	const speed = Math.hypot( body.vx, body.vz );
	const still = speed < STILL_SPEED && Math.abs( body.r ) < 0.03;
	const aligned = ! zone.align || alignError( body.yaw, zone.yaw ) < zone.align;
	// slow enough for the dock hands to take her lines (at a berth or a station) or to let go her anchor (the
	// anchorage): JobBoard moors her there, and the moorings stop her against the wind
	const catchable = inside && aligned && speed < CATCH_SPEED && Math.abs( body.r ) < 0.08;
	return { inside, still, aligned, catchable, ok: inside && still && aligned };

}

// the pay for a finished job: its offer, less the knocks she took and lateness
export function jobPay( job, { knocks = 0, lateS = 0 } = {} ) {

	const dmg = Math.max( 0, 1 - knocks * KNOCK_PENALTY );
	const late = lateS > 0 ? Math.max( LATE_FLOOR, 1 - ( lateS / 60 ) * LATE_PER_MIN ) : 1;
	return Math.round( job.pay * dmg * late / 10 ) * 10;

}

// reputation for a finished job: its offer's, less for a battered or late delivery (never below 1 when delivered)
export function jobRep( job, { knocks = 0, lateS = 0 } = {} ) {

	let r = job.rep;
	if ( knocks > 0.1 ) r -= 1;
	if ( knocks > 0.25 ) r -= 1;
	if ( lateS > 60 ) r -= 1;
	return Math.max( 1, r );

}

// ---- offers

// a small seeded random (mulberry32), so a set of offers can be rebuilt from its seed in the tests
export function rng( seed ) {

	let a = seed >>> 0;
	return () => {

		a = ( a + 0x6d2b79f5 ) >>> 0;
		let t = a;
		t = Math.imul( t ^ ( t >>> 15 ), t | 1 );
		t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 );
		return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;

	};

}

const pick = ( r, a ) => a[ Math.floor( r() * a.length ) % a.length ];
const dist = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );

// the turning points of the sea lanes into a zone (from wherever they start), each with the distance from it to the
// zone along its lane: [ { x, z, rest } ] (JobBoard's waypoint makes for the best one in clear sight)
const _lanes = new Map();
export function lanesInto( zoneId ) {

	if ( _lanes.has( zoneId ) ) return _lanes.get( zoneId );
	const Z = DOCK_ZONES[ zoneId ], out = [];
	for ( const [ key, pts ] of Object.entries( SEA_LANES ) ) {

		const [ a, b ] = key.split( '>' );
		if ( a !== zoneId && b !== zoneId ) continue;
		const seq = ( b === zoneId ? pts : [ ...pts ].reverse() ).map( ( [ x, z ] ) => ( { x, z, rest: 0 } ) );
		let rest = 0, next = Z;
		for ( let i = seq.length - 1; i >= 0; i -- ) {

			rest += Math.hypot( next.x - seq[ i ].x, next.z - seq[ i ].z );
			seq[ i ].rest = rest;
			next = seq[ i ];

		}

		out.push( ...seq );

	}

	_lanes.set( zoneId, out );
	return out;

}

// the way by water between two dock zones (m): round the island and its shoals where the straight line crosses
// them (SEA_ROUTES, measured on the terrain by tools/routes/sea-routes.mjs), else the straight line
export function seaDist( a, b ) {

	if ( a === b ) return 0;
	return SEA_ROUTES[ `${ a.id }>${ b.id }` ] ?? SEA_ROUTES[ `${ b.id }>${ a.id }` ] ?? dist( a, b );

}

// (generated by tools/routes/sea-routes.mjs)
export const SEA_ROUTES = {
	'pier>barges': 85,
	'pier>deep': 110,
	'pier>anchorage': 280,
	'pier>west': 835, // straight: 503
	'pier>east': 865, // straight: 468
	'pier>southwest': 455,
	'pier>southeast': 440,
	'pier>midway': 1000,
	'pier>south': 1730,
	'pier>far-east': 1675,
	'pier>far-west': 1605,
	'barges>deep': 130,
	'barges>anchorage': 250,
	'barges>west': 885, // straight: 571
	'barges>east': 800, // straight: 406
	'barges>southwest': 450,
	'barges>southeast': 375,
	'barges>midway': 965,
	'barges>south': 1690,
	'barges>far-east': 1615,
	'barges>far-west': 1655,
	'deep>anchorage': 195,
	'deep>west': 755, // straight: 478
	'deep>east': 800, // straight: 524
	'deep>southwest': 350,
	'deep>southeast': 360,
	'deep>midway': 900,
	'deep>south': 1630,
	'deep>far-east': 1610,
	'deep>far-west': 1525,
	'anchorage>west': 740, // straight: 618
	'anchorage>east': 670, // straight: 527
	'anchorage>southwest': 275,
	'anchorage>southeast': 195,
	'anchorage>midway': 720,
	'anchorage>south': 1450,
	'anchorage>far-east': 1485,
	'anchorage>far-west': 1515,
	'west>east': 1400, // straight: 969
	'west>southwest': 545,
	'west>southeast': 925, // straight: 802
	'west>midway': 1195,
	'west>south': 1910,
	'west>far-east': 2215,
	'west>far-west': 1250,
	'east>southwest': 895,
	'east>southeast': 515,
	'east>midway': 1160,
	'east>south': 1845,
	'east>far-east': 1230,
	'east>far-west': 2135,
	'southwest>southeast': 395,
	'southwest>midway': 670,
	'southwest>south': 1385,
	'southwest>far-east': 1670,
	'southwest>far-west': 1240,
	'southeast>midway': 665,
	'southeast>south': 1350,
	'southeast>far-east': 1290,
	'southeast>far-west': 1620,
	'midway>south': 730,
	'midway>far-east': 1335,
	'midway>far-west': 1280,
	'south>far-east': 1585,
	'south>far-west': 1575,
	'far-east>far-west': 2605,
};
// the turning points of the way by water where the straight line runs aground (from the first zone to the second)
export const SEA_LANES = {
	'pier>west': [ [ -244, 328 ], [ -340, 292 ], [ -436, 100 ] ],
	'pier>east': [ [ 260, 376 ], [ 428, 244 ] ],
	'pier>far-east': [ [ 260, 376 ] ],
	'pier>far-west': [ [ -244, 328 ] ],
	'barges>west': [ [ -244, 328 ], [ -340, 292 ], [ -436, 100 ] ],
	'barges>east': [ [ 224, 352 ], [ 380, 304 ], [ 464, 148 ] ],
	'barges>far-east': [ [ 224, 352 ] ],
	'barges>far-west': [ [ -244, 328 ] ],
	'deep>west': [ [ -244, 328 ], [ -340, 292 ], [ -436, 100 ] ],
	'deep>east': [ [ 308, 376 ], [ 464, 160 ] ],
	'deep>far-east': [ [ 344, 400 ] ],
	'deep>far-west': [ [ -244, 328 ] ],
	'anchorage>west': [ [ -328, 304 ], [ -436, 100 ] ],
	'anchorage>east': [ [ 344, 340 ], [ 464, 160 ] ],
	'west>east': [ [ -376, 280 ], [ -196, 340 ], [ 344, 340 ], [ 464, 160 ] ],
	'west>southwest': [ [ -376, 280 ] ],
	'west>southeast': [ [ -376, 280 ], [ -196, 340 ] ],
	'west>midway': [ [ -172, 856 ] ],
	'west>far-east': [ [ -376, 280 ] ],
	'east>southwest': [ [ 404, 280 ], [ 164, 388 ] ],
	'east>southeast': [ [ 404, 280 ] ],
	'east>midway': [ [ 80, 988 ] ],
	'east>far-west': [ [ 404, 280 ], [ -1168, 976 ] ],
};
// (end of the generated tables)
// pick a key by weight: ws { key: weight }
const weighted = ( r, ws ) => {

	const keys = Object.keys( ws ).filter( ( k ) => ws[ k ] > 0 );
	let x = r() * keys.reduce( ( a, k ) => a + ws[ k ], 0 );
	for ( const k of keys ) if ( ( x -= ws[ k ] ) < 0 ) return k;
	return keys[ keys.length - 1 ];

};

// ---- pay

// $ per minute of clean work, and reputation per minute, by grade (minTier)
export const GRADE_RATE = [ 0, 700, 1150, 1700, 2100 ];
export const GRADE_REP = [ 0, 0.6, 0.6, 0.6, 0.6 ];
// how fast a tug of each grade does the work (m/s): cruising (0.9 of her top speed), and her steady tow of each
// vessel, measured on the real hull and towline by a careful skipper (knots; test/game-logic.mjs checks two), x0.85
// for getting her going and the turns
const CRUISE = [ 0, 8.8, 8.5, 7.3, 8.2 ];
const TOW_KN = {
	1: { flat: 8.9, barge: 5.9, freighter: 4.6, launch: 10.5, sportfisher: 10.5, trawler: 10.9 },
	2: { flat: 11.3, barge: 8.2, freighter: 7.0, launch: 12.9, sportfisher: 12.9, trawler: 13.3 },
	3: { flat: 12.4, barge: 9.9, freighter: 9.0, launch: 13.3, sportfisher: 13.3, trawler: 13.5 },
	4: { flat: 15.0, barge: 12.5, freighter: 11.7, launch: 15.8, sportfisher: 15.8, trawler: 16.0 },
};
export const towSpeed = ( grade, type ) => TOW_KN[ grade ][ type ] * 0.5144 * 0.85;
export const HITCH_S = 60; // making fast (and twice that to pull a boat off the ground)
export const BERTH_S = { berth: 90, station: 90, deep: 150, anchorage: 40 }; // laying her in the zone and holding her
// ...and longer for a heavy tow, which takes a long time to get going and to stop: x( 1 + 0.8 m / 520 t )
const HEAVY = 0.8 / 520000;

// a clean run of a job by a tug of its grade, in seconds: { out (from harbour services to her), hitch, tow, berth,
// total }
export function jobTime( job ) {

	const g = job.minTier || 1, zone = DOCK_ZONES[ job.zone ];
	const out = ( job.from ? seaDist( DOCK_ZONES.pier, DOCK_ZONES[ job.from ] ) : dist( DOCK_ZONES.pier, job.start ) ) / CRUISE[ g ];
	const hitch = HITCH_S * ( job.start.aground ? 2 : 1 );
	const tow = job.dist / towSpeed( g, job.type );
	const berth = ( zone.dolphins ? BERTH_S.deep : BERTH_S[ zone.kind ] ) * ( 1 + HEAVY * VESSEL_TYPES[ job.type ].mass );
	return { out, hitch, tow, berth, total: out + hitch + tow + berth };

}

// a job's pay, reputation and time allowed, from its clean run and its difficulty (x pay and reputation)
function price( job, difficulty = 1 ) {

	const t = jobTime( job ), g = job.minTier || 1, min = t.total / 60;
	const pay = GRADE_RATE[ g ] * min * difficulty;
	job.pay = Math.round( pay / ( pay < 20000 ? 50 : 100 ) ) * ( pay < 20000 ? 50 : 100 );
	job.rep = Math.max( 1, Math.round( GRADE_REP[ g ] * min * difficulty ) );
	// the clock runs from taking the job for a boat out there, else from making fast
	const timed = OUT_THERE.has( job.kind ) ? t.total : t.tow + t.berth;
	job.timeS = Math.round( timed * 1.7 + 120 );
	job.cleanS = Math.round( t.total );
	return job;

}

// the bands out to sea for rescues, by grade (distance from the harbour; the Coastal Waters, the Open Sea, the
// Deep Water)
export const RESCUE_BANDS = [
	null,
	{ tier: 1, r0: 260, r1: 620, zone: 'the Coastal Waters' },
	{ tier: 2, r0: 760, r1: 1250, zone: 'the Open Sea' },
	{ tier: 3, r0: 1480, r1: 2050, zone: 'the Deep Water' },
];
// ocean salvage: out in the Deep Water (DangerZones tier 3)
export const SALVAGE_BAND = { tier: 3, r0: 1480, r1: 2050 };

// what the board leans toward for each tug tier (a job above her grade shows, locked: something to aim for)
const HAUL_MIX = [ null, { flat: 0.8, barge: 0.2 }, { flat: 0.3, barge: 0.55, long: 0.15 }, { flat: 0.15, barge: 0.3, long: 0.45, far: 0.1 }, { flat: 0.1, barge: 0.2, long: 0.3, far: 0.4 } ];
const ROUTE_GRADE = { flat: 1, barge: 2, long: 3, far: 4 }; // a haul's grade by its route
export const MIN_DOABLE = 3; // offers on a board that the tug in use may take, at the least
const RESCUE_MIX = [ null, { 1: 0.85, 2: 0.15 }, { 1: 0.35, 2: 0.55, 3: 0.1 }, { 1: 0.15, 2: 0.35, 3: 0.5 }, { 1: 0.15, 2: 0.35, 3: 0.5 } ];

let _seq = 0;

// one job of `kind` ('haul' | 'rescue' | 'pilot' | 'salvage'). ctx: { tier } (the tug in use: what the board
// leans toward), and to settle it: route (a haul's: flat, barge, long, far), band (a rescue's: 1 to 3). Positions are where she is wanted: the game moves her to the nearest water deep enough
// (Towing.findWater).
export function makeJob( kind, r, ctx = {} ) {

	const id = 'job' + ( ++ _seq ), tier = Math.max( 1, Math.min( 4, ctx.tier || 1 ) );
	if ( kind === 'haul' ) {

		// deck barges and container barges between the inner berths; container barges on the long hauls
		const route = ctx.route || weighted( r, HAUL_MIX[ tier ] );
		const type = route === 'flat' ? 'flat' : 'barge';
		const grade = ROUTE_GRADE[ route ];
		let from, to;
		if ( route === 'flat' || route === 'barge' ) {

			from = DOCK_ZONES[ pick( r, HAUL_BERTHS ) ];
			to = from;
			while ( to === from ) to = DOCK_ZONES[ pick( r, HAUL_BERTHS ) ];

		} else {

			// one end out there, the other in the harbour or at an inner station (a far haul may run from Midway)
			const outer = DOCK_ZONES[ pick( r, route === 'long' ? LONG_BERTHS : FAR_BERTHS ) ];
			const inner = DOCK_ZONES[ pick( r, route === 'far' ? [ ...HAUL_BERTHS, ...LONG_BERTHS ] : HAUL_BERTHS ) ];
			[ from, to ] = r() < 0.5 ? [ outer, inner ] : [ inner, outer ];

		}

		const label = VESSEL_TYPES[ type ].label.toLowerCase();
		return price( {
			id, kind, type, route, title: route === 'long' || route === 'far' ? `Long haul: a ${ label }` : `Haul a ${ label }`,
			from: from.id, zone: to.id, fromName: from.name, toName: to.name,
			start: { x: from.x, z: from.z, yaw: from.yaw, state: 'moored' },
			dist: seaDist( from, to ), minTier: grade,
			blurb: `${ type === 'barge' ? 'Loaded containers' : 'An empty deck barge' }, moored at ${ from.name }. Deliver her to ${ to.name }${ route === 'far' ? ', across the Deep Water' : route === 'long' ? ', out across the Open Sea' : '' }.`,
		} );

	}

	if ( kind === 'rescue' ) {

		const band = RESCUE_BANDS[ ctx.band || Number( weighted( r, RESCUE_MIX[ tier ] ) ) ];
		const a = 0.15 * Math.PI + r() * 0.7 * Math.PI; // the seaward half (the island lies to the north)
		const rad = band.r0 + r() * ( band.r1 - band.r0 );
		const x = HARBOUR.x + Math.cos( a ) * rad, z = HARBOUR.z + Math.sin( a ) * rad;
		const type = pick( r, [ 'launch', 'sportfisher', 'trawler' ] );
		// (aground only in the Coastal Waters: further out there is no shoal for her to be on)
		const trouble = pick( r, band.tier === 1 ? [ 'adrift', 'adrift', 'leaking', 'aground' ] : [ 'adrift', 'adrift', 'leaking', 'leaking' ] );
		const to = DOCK_ZONES.pier;
		const job = price( {
			id, kind, type, trouble, title: trouble === 'aground' ? 'Salvage a grounded boat' : trouble === 'leaking' ? 'Rescue a sinking boat' : 'Rescue a boat adrift',
			zone: to.id, toName: to.name, tier: band.tier, where: band.zone,
			start: { x, z, yaw: r() * Math.PI * 2, state: 'adrift', aground: trouble === 'aground' },
			dist: Math.hypot( x - to.x, z - to.z ), minTier: band.tier,
			blurb: trouble === 'aground' ? 'Run aground and stuck fast. Pull her off without tearing her open, then bring her in.'
				: trouble === 'leaking' ? 'Engine dead and taking on water. She will go down if you take too long.'
					: 'Engine failure, drifting with the wind. Bring her in to the pier.',
		}, trouble === 'aground' ? 1.2 : trouble === 'leaking' ? 1.15 : 1 );
		job.start.leakS = trouble === 'leaking' ? Math.round( job.timeS * 1.35 ) : 0;
		return job;

	}

	if ( kind === 'salvage' ) {

		const a = 0.2 * Math.PI + r() * 0.6 * Math.PI; // the seaward half
		const rad = SALVAGE_BAND.r0 + r() * ( SALVAGE_BAND.r1 - SALVAGE_BAND.r0 );
		const x = HARBOUR.x + Math.cos( a ) * rad, z = HARBOUR.z + Math.sin( a ) * rad;
		const to = DOCK_ZONES.anchorage;
		const sinking = r() < 0.3;
		const job = price( {
			id, kind, type: 'freighter', trouble: sinking ? 'leaking' : 'adrift', title: sinking ? 'Save a sinking freighter' : 'Salvage a drifting freighter',
			zone: to.id, toName: to.name, tier: SALVAGE_BAND.tier,
			start: { x, z, yaw: r() * Math.PI * 2, state: 'adrift' },
			dist: Math.hypot( x - to.x, z - to.z ), minTier: 4,
			blurb: sinking ? 'A freighter abandoned in the Deep Water, holed and settling. Get a line on her and bring her in before she goes.'
				: 'A freighter with a dead engine, drifting in the Deep Water, 520 tonnes. Bring her in to the outer anchorage.',
		}, sinking ? 1.2 : 1 );
		job.start.leakS = sinking ? Math.round( job.timeS * 1.4 ) : 0;
		return job;

	}

	// pilot: in from the anchorage to the deepwater berth (laid between the dolphins: harder), or out
	const inbound = r() < 0.65;
	const A = DOCK_ZONES.anchorage, B = DOCK_ZONES.deep;
	const from = inbound ? A : B, to = inbound ? B : A;
	return price( {
		id, kind: 'pilot', type: 'freighter', inbound, title: inbound ? 'Berth a freighter' : 'Take a freighter out',
		from: from.id, zone: to.id, fromName: from.name, toName: to.name,
		start: { x: from.x + ( inbound ? ( r() - 0.5 ) * 30 : 0 ), z: from.z + ( inbound ? ( r() - 0.5 ) * 30 : 0 ), yaw: inbound ? r() * Math.PI * 2 : B.yaw, state: 'moored' },
		dist: seaDist( from, to ), minTier: 3,
		blurb: inbound ? 'A dead ship at the outer anchorage, 520 tonnes. Bring her in and lay her alongside the dolphins, stopped and lined up.'
			: 'A dead ship at the deepwater berth. Pull her off the dolphins without a scrape and leave her at the outer anchorage.',
	}, inbound ? 1.15 : 1 );

}

// the board: one of each kind (a job above your tug's rating shows, locked: something to aim for), and hauls and
// rescues she may take until there are MIN_DOABLE of those, listed first. ctx: { tier, first } (first: a new
// captain, whose board opens with a short deck-barge haul marked first)
export function makeOffers( r, ctx = {} ) {

	const tier = Math.max( 1, Math.min( 4, ctx.tier || 1 ) ), can = ( j ) => j.minTier <= tier;
	// one of each kind (the bigger work shows, locked: something to aim for)...
	const board = JOB_KINDS.map( ( k ) => makeJob( k, r, ctx ) );
	// ...and enough she may take: hauls and rescues at her grade or under it
	const haulMix = Object.fromEntries( Object.entries( HAUL_MIX[ tier ] ).filter( ( [ k ] ) => ROUTE_GRADE[ k ] <= tier ) );
	const rescueMix = Object.fromEntries( Object.entries( RESCUE_MIX[ tier ] ).filter( ( [ k ] ) => Number( k ) <= tier ) );
	for ( let k = 0; board.filter( can ).length < MIN_DOABLE; k ++ ) {

		board.push( k % 2 === 0 ? makeJob( 'haul', r, { ...ctx, route: weighted( r, haulMix ) } ) : makeJob( 'rescue', r, { ...ctx, band: Number( weighted( r, rescueMix ) ) } ) );

	}

	// a new captain's first job: the shortest of three deck-barge hauls, at the top of the board
	if ( ctx.first ) {

		const easy = [ 0, 1, 2 ].map( () => makeJob( 'haul', r, { ...ctx, route: 'flat' } ) ).sort( ( a, b ) => a.dist - b.dist )[ 0 ];
		easy.first = true;
		const i = board.findIndex( ( j ) => can( j ) && j.kind === 'haul' );
		if ( i >= 0 ) board.splice( i, 1 );
		board.unshift( easy );

	}

	// the work she may take first, the rest after it (each in the order made)
	return [ ...board.filter( can ), ...board.filter( ( j ) => ! can( j ) ) ];

}

// a rescue aground, settled on the water the game really has (JobBoard finds the shoal): spot { x, z, yaw } puts
// her on it (her distance and pay from there), null (no shoal near her) makes her a boat adrift, paid as one
export function groundAt( job, spot ) {

	if ( ! job.start.aground ) return job;
	if ( spot ) {

		Object.assign( job.start, { x: spot.x, z: spot.z, yaw: spot.yaw, shoal: true } );
		const to = DOCK_ZONES[ job.zone ];
		job.dist = Math.hypot( spot.x - to.x, spot.z - to.z );
		return price( job, 1.2 );

	}

	Object.assign( job, { trouble: 'adrift', title: 'Rescue a boat adrift', blurb: 'Engine failure, drifting with the wind. Bring her in to the pier.' } );
	job.start.aground = false;
	return price( job, 1 );

}

// what a failed job costs you: { fee, rep }. Giving it up: a cancellation fee and half its reputation; losing her
// (she sank): the owner's claim and all of it
export function failCost( job, sank = false ) {

	const fee = Math.round( job.pay * ( sank ? 0.25 : 0.15 ) / 50 ) * 50;
	return { fee, rep: sank ? Math.max( 3, job.rep ) : Math.max( 2, Math.ceil( job.rep / 2 ) ) };

}
