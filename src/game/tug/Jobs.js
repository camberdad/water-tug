import { STATIONS } from '../Harbours.js';
import { HARBOUR } from '../DangerZones.js';
import { VESSEL_TYPES } from './VesselTypes.js';

// Water Tug, Phase 2: harbour jobs. Plain data and pure functions (the node tests read them; JobBoard.js runs
// them in the game).
//
//   Barge hauling      a moored barge from one berth to another (the barge berth in the harbour, the four inner
//                      sea stations). Container barges are heavier and pay more.
//   Rescue & salvage   a boat broken down out on the water: drifting, leaking (she sinks if you are too slow) or
//                      aground (pull her off first). Tow her to the pier berth. Further out pays more.
//   Harbour piloting   a coastal freighter with no engine: from the outer anchorage into the deepwater berth
//                      (stopped between the dolphins, lying along them), or back out.
//   Ocean salvage      (Phase 3) a dead freighter far out in the Deep Water, drifting or sinking: bring her in to
//                      the outer anchorage.
//
// Phase 3: each job is rated for a tug tier (minTier: BoatCatalog TUG_TIERS): deck barges and the near rescues
// for the Harbor Skiff, container barges and the far rescues for a Coastal Utility, piloting for a Heavy Azimuth,
// ocean salvage for the Ocean Salvage tug. A bigger tug can do all the smaller work. Your rank (Career.js) opens
// the bigger tugs.
//
// A job is delivered when the tow lies inside the destination zone (all of her for a berth), nearly stopped
// and, for a berth, lined up with it, for a few seconds. The pay drops with every knock she takes (the
// collision penalty) and for every minute past the time allowed; a tow that sinks fails the job.

export const HOLD_S = 4; // s she must lie still in the zone
export const STILL_SPEED = 0.35; // m/s: "stopped" (and turning under ~1.7 deg/s)
export const LATE_PER_MIN = 0.2; // pay lost per minute late...
export const LATE_FLOOR = 0.4; // ...down to this much of it
export const KNOCK_PENALTY = 2.5; // pay lost per unit of knock damage (integrity 0..1): a 10% dent costs 25%
export const JOB_KINDS = [ 'haul', 'rescue', 'pilot', 'salvage' ];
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
};

export const HAUL_BERTHS = [ 'barges', 'west', 'east', 'southwest', 'southeast' ];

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
	const still = Math.hypot( body.vx, body.vz ) < STILL_SPEED && Math.abs( body.r ) < 0.03;
	const aligned = ! zone.align || alignError( body.yaw, zone.yaw ) < zone.align;
	return { inside, still, aligned, ok: inside && still && aligned };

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
const round = ( v, to = 50 ) => Math.round( v / to ) * to;

// rescue spots: far enough out to be a trip, by danger band (distance from the harbour)
const RESCUE_BANDS = [
	{ tier: 1, r0: 260, r1: 620, mul: 1 },
	{ tier: 2, r0: 760, r1: 1250, mul: 1.6 },
];
// ocean salvage: out in the Deep Water (DangerZones tier 3)
export const SALVAGE_BAND = { tier: 3, r0: 1480, r1: 2050 };

let _seq = 0;

// one job of `kind` ('haul' | 'rescue' | 'pilot' | 'salvage'). ctx: { tier } (the tug in use: what the board
// leans toward). Positions are where she is wanted: the game moves her to the nearest water deep enough
// (Towing.findWater).
export function makeJob( kind, r, ctx = {} ) {

	const id = 'job' + ( ++ _seq ), tier = ctx.tier || 1;
	if ( kind === 'haul' ) {

		const from = DOCK_ZONES[ pick( r, HAUL_BERTHS ) ];
		let to = from;
		while ( to === from ) to = DOCK_ZONES[ pick( r, HAUL_BERTHS ) ];
		// a skiff's board is mostly deck barges (now and then a container barge to aim for)
		const type = r() < ( tier >= 2 ? 0.5 : 0.8 ) ? 'flat' : 'barge';
		const d = dist( from, to );
		const mul = type === 'barge' ? 1.6 : 1;
		return {
			id, kind, type, title: `Haul a ${ VESSEL_TYPES[ type ].label.toLowerCase() }`,
			from: from.id, zone: to.id, fromName: from.name, toName: to.name,
			start: { x: from.x, z: from.z, yaw: from.yaw, state: 'moored' },
			dist: d, pay: round( ( 2500 + d * 12 ) * mul ), rep: type === 'barge' ? 4 : 3, minTier: type === 'barge' ? 2 : 1,
			timeS: Math.round( d / ( type === 'barge' ? 1.3 : 1.7 ) + 180 ),
			blurb: `${ type === 'barge' ? 'Loaded containers' : 'An empty deck barge' }, moored at ${ from.name }. Deliver her to ${ to.name }.`,
		};

	}

	if ( kind === 'rescue' ) {

		// the far band for a Coastal Utility or bigger, now and then
		const band = r() < 0.6 || tier < 2 ? RESCUE_BANDS[ 0 ] : RESCUE_BANDS[ 1 ];
		const a = 0.15 * Math.PI + r() * 0.7 * Math.PI; // the seaward half (the island lies to the north)
		const rad = band.r0 + r() * ( band.r1 - band.r0 );
		const x = HARBOUR.x + Math.cos( a ) * rad, z = HARBOUR.z + Math.sin( a ) * rad;
		const type = pick( r, [ 'launch', 'sportfisher', 'trawler' ] );
		const trouble = pick( r, [ 'adrift', 'adrift', 'leaking', 'aground' ] );
		const to = DOCK_ZONES.pier;
		const d = Math.hypot( x - to.x, z - to.z );
		const tmul = trouble === 'aground' ? 1.4 : trouble === 'leaking' ? 1.3 : 1;
		const timeS = Math.round( d * 2 / 2.4 + 240 );
		return {
			id, kind, type, trouble, title: trouble === 'aground' ? 'Salvage a grounded boat' : trouble === 'leaking' ? 'Rescue a sinking boat' : 'Rescue a boat adrift',
			zone: to.id, toName: to.name, tier: band.tier,
			start: { x, z, yaw: r() * Math.PI * 2, state: 'adrift', aground: trouble === 'aground', leakS: trouble === 'leaking' ? Math.round( timeS * 1.35 ) : 0 },
			dist: d, pay: round( ( 2000 + d * 10 ) * band.mul * tmul ), rep: 3 + band.tier + ( trouble === 'adrift' ? 0 : 1 ),
			timeS, minTier: band.tier,
			blurb: trouble === 'aground' ? 'Run aground and stuck fast. Pull her off without tearing her open, then bring her in.'
				: trouble === 'leaking' ? 'Engine dead and taking on water. She will go down if you take too long.'
					: 'Engine failure, drifting with the wind. Bring her in to the pier.',
		};

	}

	if ( kind === 'salvage' ) {

		const a = 0.2 * Math.PI + r() * 0.6 * Math.PI; // the seaward half
		const rad = SALVAGE_BAND.r0 + r() * ( SALVAGE_BAND.r1 - SALVAGE_BAND.r0 );
		const x = HARBOUR.x + Math.cos( a ) * rad, z = HARBOUR.z + Math.sin( a ) * rad;
		const to = DOCK_ZONES.anchorage;
		const d = Math.hypot( x - to.x, z - to.z );
		const sinking = r() < 0.3;
		const timeS = Math.round( d / 1.1 + 420 );
		return {
			id, kind, type: 'freighter', trouble: sinking ? 'leaking' : 'adrift', title: sinking ? 'Save a sinking freighter' : 'Salvage a drifting freighter',
			zone: to.id, toName: to.name, tier: SALVAGE_BAND.tier,
			start: { x, z, yaw: r() * Math.PI * 2, state: 'adrift', leakS: sinking ? Math.round( timeS * 1.4 ) : 0 },
			dist: d, pay: round( ( 20000 + d * 22 ) * ( sinking ? 1.3 : 1 ), 100 ), rep: sinking ? 14 : 12, timeS, minTier: 4,
			blurb: sinking ? 'A freighter abandoned in the Deep Water, holed and settling. Get a line on her and bring her in before she goes.'
				: 'A freighter with a dead engine, drifting in the Deep Water, 520 tonnes. Bring her in to the outer anchorage.',
		};

	}

	// pilot: in from the anchorage to the deepwater berth, or out
	const inbound = r() < 0.65;
	const A = DOCK_ZONES.anchorage, B = DOCK_ZONES.deep;
	const from = inbound ? A : B, to = inbound ? B : A;
	return {
		id, kind: 'pilot', type: 'freighter', inbound, title: inbound ? 'Berth a freighter' : 'Take a freighter out',
		from: from.id, zone: to.id, fromName: from.name, toName: to.name,
		start: { x: from.x + ( inbound ? ( r() - 0.5 ) * 30 : 0 ), z: from.z + ( inbound ? ( r() - 0.5 ) * 30 : 0 ), yaw: inbound ? r() * Math.PI * 2 : B.yaw, state: 'moored' },
		dist: dist( from, to ), pay: inbound ? 18000 : 14000, rep: inbound ? 8 : 6, timeS: inbound ? 720 : 600,
		minTier: 3,
		blurb: inbound ? 'A dead ship at the outer anchorage, 520 tonnes. Bring her in and lay her alongside the dolphins, stopped and lined up.'
			: 'A dead ship at the deepwater berth. Pull her off the dolphins without a scrape and leave her at the outer anchorage.',
	};

}

// the board: one of each kind (a job above your tug's rating shows, locked: something to aim for)
export function makeOffers( r, ctx = {} ) {

	return JOB_KINDS.map( ( k ) => makeJob( k, r, ctx ) );

}
