import { Group, Mesh, Vector3 } from '../../engine/index.js';
import { G } from '../../engine/render/Frame.js';
import { prepare, mergePrepared, box, cylinder, loft, fanCap } from '../../world/boat/GeoKit.js';
import { PAT } from '../GameMaterials.js';
import { loadBoatGeometry, boatModelMaterial } from '../Boats.js';
import { hullOutline, densify } from './HullContact.js';
import { Hull2D } from './TowPhysics.js';
import { VESSEL_TYPES } from './VesselTypes.js';

// Water Tug: a vessel on the water (a barge, a freighter, a broken-down boat): its hull physics (Hull2D, stepped
// with the tug's 120 Hz substeps by Towing.js), its mesh, and how it rides the waves (heave, pitch and roll
// from the water under its bow and either quarter, three GPU water queries, eased: a long hull spans the
// waves and moves less).
//
//   state       'moored' (lines ashore or an anchor down) | 'adrift' | 'towed' | 'aground' | 'sinking'
//   integrity   0..1: knocks (the tug, other hulls, the dock, the sea floor) take it down; at 0 she founders

const _v = new Vector3();
const _w = new Vector3();
const _p = { x: 0, z: 0 };
let _id = 0;

// ------------------------------------------------------------------ the procedural barges

const HULL_COL = 0x2e2420;
const STRIPE_COL = 0xb8b2a2;
const DECK_COL = 0x5a544c;
const CONTAINERS = [ 0x9e2a1e, 0x1f4e8c, 0x2f6b3a, 0xc46a1a, 0x707070, 0x9a8a2a, 0x7a2a5a, 0xd8d4c8 ];

const V = ( x, y, z ) => new Vector3( x, y, z );

// a raked deck barge (a scow: full-width deck, the bottom sweeping up fore and aft) with its bitts, a low
// coaming along each side, and its cargo. Boat frame: +z forward, +x port, y 0 at the waterline.
export function buildBargeGeometry( def ) {

	const L = def.length, B = def.beam, T = def.draft, fb = def.freeboard;
	const w = B / 2, hl = L / 2, rake = Math.min( 3.2, L * 0.14 );
	const yEnd = - Math.min( 0.35, T * 0.4 ); // the bottom at the ends of the rakes
	const parts = [];
	const steel = ( g, color, pattern = PAT.rusty, rough = 0.75 ) => parts.push( prepare( g, { color, rough, metal: 0.25, pattern } ) );
	// the hull below the boot stripe: lofted over the stern rake, the body and the bow rake (crisp knuckles)
	const section = ( z, yb ) => [ V( w, 0.15, z ), V( w, yb + 0.3, z ), V( w - 0.3, yb, z ), V( - w + 0.3, yb, z ), V( - w, yb + 0.3, z ), V( - w, 0.15, z ) ];
	const zs = [ [ - hl, yEnd ], [ - hl + rake, - T ], [ hl - rake, - T ], [ hl, yEnd ] ];
	for ( let i = 0; i < 3; i ++ ) steel( loft( [ section( zs[ i ][ 0 ], zs[ i ][ 1 ] ), section( zs[ i + 1 ][ 0 ], zs[ i + 1 ][ 1 ] ) ] ), HULL_COL );
	// the sides above it: the boot stripe and the topsides, both sides, full length
	for ( const sx of [ 1, - 1 ] ) {

		steel( loft( [ [ V( sx * w, 0.45, - hl ), V( sx * w, 0.15, - hl ) ], [ V( sx * w, 0.45, hl ), V( sx * w, 0.15, hl ) ] ] ), STRIPE_COL, PAT.plain, 0.6 );
		steel( loft( [ [ V( sx * w, fb, - hl ), V( sx * w, 0.45, - hl ) ], [ V( sx * w, fb, hl ), V( sx * w, 0.45, hl ) ] ] ), HULL_COL );

	}

	// the headlogs (the flat ends)
	for ( const [ z, yb, n ] of [ [ - hl, yEnd, - 1 ], [ hl, yEnd, 1 ] ] ) {

		const loop = [ V( w, fb, z ), V( w, 0.45, z ), V( w, 0.15, z ), V( w, yb + 0.3, z ), V( w - 0.3, yb, z ), V( - w + 0.3, yb, z ), V( - w, yb + 0.3, z ), V( - w, 0.15, z ), V( - w, 0.45, z ), V( - w, fb, z ) ];
		steel( fanCap( loop, V( 0, 0, n ) ), HULL_COL );

	}

	// the deck, the coamings and the bitts (where the towline is made fast)
	steel( box( B, 0.12, L ).translate( 0, fb - 0.06, 0 ), DECK_COL, PAT.rusty, 0.85 );
	for ( const sx of [ 1, - 1 ] ) steel( box( 0.16, 0.5, L - 0.6 ).translate( sx * ( w - 0.08 ), fb + 0.25, 0 ), HULL_COL );
	for ( const sz of [ 1, - 1 ] ) {

		steel( box( B - 2.4, 0.5, 0.16 ).translate( 0, fb + 0.25, sz * ( hl - 0.08 ) ), HULL_COL );
		const bz = def.tow[ sz > 0 ? 'bow' : 'stern' ][ 2 ];
		for ( const sx of [ 1, - 1 ] ) {

			steel( cylinder( 0.17, 0.2, 0.62, 12 ).translate( sx * 0.42, fb + 0.31, bz ), 0xd8a018, PAT.rusty, 0.5 );
			steel( cylinder( 0.24, 0.24, 0.05, 12 ).translate( sx * 0.42, fb + 0.64, bz ), 0xd8a018, PAT.rusty, 0.5 );

		}

	}

	// cargo: rows of 20 ft boxes, two high down the middle
	if ( def.cargo === 'containers' ) {

		const cl = 5.5, cw = 2.3, ch = 2.5, gap = 0.12;
		const nx = Math.max( 1, Math.floor( ( B - 0.8 ) / ( cw + gap ) ) );
		const nz = Math.max( 1, Math.floor( ( L - 5.8 ) / ( cl + gap ) ) );
		let k = 7;
		for ( let iz = 0; iz < nz; iz ++ ) for ( let ix = 0; ix < nx; ix ++ ) {

			const x = ( ix - ( nx - 1 ) / 2 ) * ( cw + gap ), z = ( iz - ( nz - 1 ) / 2 ) * ( cl + gap );
			const tiers = ix === Math.floor( nx / 2 ) || ( ix + iz ) % 3 === 0 ? 2 : 1;
			for ( let t = 0; t < tiers; t ++ ) {

				k = ( k * 7 + 3 ) % CONTAINERS.length;
				steel( box( cw, ch, cl ).translate( x, fb + ch / 2 + t * ch, z ), CONTAINERS[ k ], PAT.rusty, 0.7 );

			}

		}

	}

	const g = mergePrepared( parts );
	g.computeBoundingBox();
	g.computeBoundingSphere();
	return g;

}

const _bargeCache = new Map();
function bargeGeometry( def ) {

	if ( ! _bargeCache.has( def.id ) ) _bargeCache.set( def.id, buildBargeGeometry( def ) );
	return _bargeCache.get( def.id );

}

// ------------------------------------------------------------------ a vessel

export class Vessel {

	constructor( towing, typeId, { name = null, x = 0, z = 0, yaw = 0, state = 'moored' } = {} ) {

		const def = this.def = VESSEL_TYPES[ typeId ];
		if ( ! def ) throw new Error( 'unknown vessel type ' + typeId );
		this.towing = towing;
		this.app = towing.app;
		this.id = 'v' + ( ++ _id );
		this.typeId = typeId;
		this.category = def.category;
		this.name = name || def.names[ Math.floor( Math.random() * def.names.length ) ];
		this.body = new Hull2D( def, { x, z, yaw } );
		this.home = { x, z, yaw, state };
		this.pos = new Vector3( x, 0, z );
		this.labelY = def.labelY;
		this.integrity = 1;
		this.leak = 0; // integrity lost per second (a hull taking on water: Phase 2's rescues)
		this.active = true;
		this.sink = 0; // m she has settled while sinking
		this.goneT = 0;
		this.state = state;
		if ( state === 'moored' ) this.body.moor = { x, z, yaw };
		// the waterline outline (hull contacts), and a denser one for the dock's posts
		this.shape = hullOutline( def.beam / 2, def.length / 2 );
		this.dockShape = densify( this.shape, 1.6 );
		this.radius = Math.hypot( def.beam / 2, def.length / 2 );
		this.poly = [];
		this.tow = { bow: new Vector3().fromArray( def.tow.bow ), stern: new Vector3().fromArray( def.tow.stern ) };
		// barges and ships: bitts at the shoulders and quarters too (x is to port)
		if ( def.category !== 'disabled' ) {

			const y = this.tow.bow.y, x = def.beam / 2 - 0.35, z = def.length * 0.32;
			this.tow.portBow = new Vector3( x, y, z );
			this.tow.stbdBow = new Vector3( - x, y, z );
			this.tow.portQtr = new Vector3( x, y, - z );
			this.tow.stbdQtr = new Vector3( - x, y, - z );

		}

		this.job = null; // the job she belongs to (JobBoard): she never respawns
		this.done = false; // her job is over (delivered or failed): no new lines on her
		this.knocked = 0; // integrity lost to knocks (not to a leak): the jobs' collision penalty
		// pose (eased)
		this.heave = 0;
		this.pitch = 0;
		this.roll = 0;
		this.phase = Math.random() * 100;

		const g = this.group = new Group();
		g.name = 'vessel-' + typeId;
		this.app.scene.add( g );
		if ( def.model ) {

			loadBoatGeometry( 'vessel-' + typeId, def.model ).then( ( geo ) => {

				if ( ! geo || ! this.group ) return;
				const m = new Mesh( geo, boatModelMaterial() );
				m.name = 'vessel-hull';
				m.castShadow = true;
				m.receiveShadow = true;
				g.add( m );
				this.mesh = m;

			} ).catch( ( e ) => console.warn( `vessel model ${ typeId } failed`, e ) );

		} else {

			const m = new Mesh( bargeGeometry( def ), boatModelMaterial() );
			m.name = 'vessel-barge';
			m.castShadow = true;
			m.receiveShadow = true;
			g.add( m );
			this.mesh = m;

		}

		// three water queries: the bow and either quarter
		this.slot = towing.allocSlots( 3 );
		this.water = [ 0, 0, 0 ];
		this.pose( 0 );

	}

	get speed() {

		return this.body.speed;

	}

	get yaw() {

		return this.body.yaw;

	}

	// a tow point (local) in the world, on the physics hull (x, z) at its deck height
	towPointWorld( end, out ) {

		const t = this.tow[ end ];
		this.body.toWorld( t.x, t.z, _p );
		return out.set( _p.x, t.y, _p.z );

	}

	// the same point on the hull as drawn (heave, pitch and roll), for the rope
	towPointVisual( end, out ) {

		this.group.updateWorldMatrix( true, false );
		return this.group.localToWorld( out.copy( this.tow[ end ] ) );

	}

	// the outline placed where she is now (for hull contacts)
	placed() {

		const b = this.body, s = Math.sin( b.yaw ), c = Math.cos( b.yaw );
		const out = this.poly;
		out.length = this.shape.length;
		for ( let i = 0; i < this.shape.length; i ++ ) {

			const [ lx, lz ] = this.shape[ i ];
			const p = out[ i ] || ( out[ i ] = [ 0, 0 ] );
			p[ 0 ] = b.x + lx * c + lz * s;
			p[ 1 ] = b.z - lx * s + lz * c;

		}

		return out;

	}

	damage( k ) {

		if ( this.state === 'sinking' || ! ( k > 0 ) ) return;
		this.knocked += Math.min( k, this.integrity );
		this.integrity = Math.max( 0, this.integrity - k );

	}

	// per frame, after the physics: the wind on her, the water under her, her pose
	update( dt ) {

		const b = this.body, app = this.app;
		if ( ! this.active ) return;
		this.pos.set( b.x, 0, b.z );
		// the wind pushes a boat that isn't held (the moorings take it otherwise)
		const wd = G.windDir ? G.windDir.value : null, ws = G.windSpeed ? G.windSpeed.value : 7;
		const wk = this.def.windage * ( ws / 7 ) * ( ws / 7 );
		b.windX = wd ? wd.x * wk : 0;
		b.windZ = wd ? wd.y * wk : 0;
		// leaking, and the end: she founders
		if ( this.leak > 0 && this.state !== 'sinking' ) this.integrity = Math.max( 0, this.integrity - this.leak * dt );
		if ( this.integrity <= 0 && this.state !== 'sinking' ) {

			this.state = 'sinking';
			b.sinking = true;
			b.moor = null;
			this.towing.onFounder( this );

		}

		if ( this.state === 'sinking' ) {

			this.sink += dt * ( 0.25 + this.sink * 0.05 );
			this.goneT += dt;
			if ( this.sink > this.def.draft + this.def.freeboard + 8 ) {

				this.active = false;
				this.group.visible = false;

			}

		}

		// ---- smoke from a badly knocked-about hull
		const ops = this.towing.ops;
		if ( ops && this.integrity < 0.45 && this.state !== 'sinking' && this.group.visible ) {

			ops.fx.smoulder( this.group.localToWorld( _w.set( 0, this.def.freeboard + 1, - this.def.length * 0.15 ) ), ( 0.45 - this.integrity ) * 2, dt );

		}

		this.pose( dt );

	}

	pose( dt ) {

		const b = this.body, def = this.def, q = this.app.query;
		const arm = def.length * 0.4, side = def.beam * 0.4;
		const s = Math.sin( b.yaw ), c = Math.cos( b.yaw );
		// the water: read back from last time, and asked for where she'll be when the answer comes
		if ( this.slot >= 0 && q ) {

			if ( q.cpuValid ) for ( let i = 0; i < 3; i ++ ) {

				const h = q.cpu[ ( this.slot + i ) * 4 ];
				if ( Number.isFinite( h ) && Math.abs( h ) < 10 ) this.water[ i ] = h;

			}

			const lead = q.latency || 0.05;
			const px = b.x + b.vx * lead, pz = b.z + b.vz * lead;
			q.setPoint( this.slot, px + arm * s, pz + arm * c );
			q.setPoint( this.slot + 1, px + side * c - arm * s, pz - side * s - arm * c );
			q.setPoint( this.slot + 2, px - side * c - arm * s, pz + side * s - arm * c );

		} else {

			const t = ( this.towing.ops ? this.towing.ops.time : 0 ) + this.phase;
			this.water[ 0 ] = Math.sin( t * 1.1 ) * 0.25;
			this.water[ 1 ] = Math.sin( t * 1.1 - 0.9 ) * 0.25;
			this.water[ 2 ] = Math.sin( t * 1.1 - 1.1 ) * 0.25;

		}

		const [ hb, hp, hs ] = this.water;
		const aft = ( hp + hs ) / 2;
		// the slope the hull feels (pushes it down the face of a wave)
		b.waveF += ( ( hb - aft ) / ( 2 * arm ) - b.waveF ) * Math.min( 1, dt * 3 );
		b.waveS += ( ( hp - hs ) / ( 2 * side ) - b.waveS ) * Math.min( 1, dt * 3 );
		// eased toward the plane through the three: a big hull answers slowly
		const k = dt > 0 ? 1 - Math.exp( - dt * 3.2 * Math.sqrt( 12 / def.length ) ) : 1;
		const u = b.vx * s + b.vz * c;
		const squat = Math.min( 0.3, Math.abs( u ) * 0.02 );
		this.heave += ( ( hb + aft ) / 2 - squat - this.heave ) * k;
		this.pitch += ( - Math.atan2( hb - aft, 2 * arm ) - this.pitch ) * k;
		this.roll += ( Math.atan2( hp - hs, 2 * side ) + ( this.state === 'sinking' ? Math.min( 0.5, this.sink * 0.05 ) : 0 ) - this.roll ) * k;
		const g = this.group;
		g.position.set( b.x, this.heave - this.sink, b.z );
		g.rotation.set( this.pitch - ( this.state === 'sinking' ? Math.min( 0.25, this.sink * 0.03 ) : 0 ), b.yaw, this.roll, 'YXZ' );
		const cam = this.app.camera.position;
		g.visible = this.active && ( b.x - cam.x ) ** 2 + ( b.z - cam.z ) ** 2 < 1600 * 1600;

	}

	// back where she started, whole again
	respawn() {

		const h = this.home, b = this.body;
		b.x = h.x; b.z = h.z; b.yaw = h.yaw;
		b.vx = 0; b.vz = 0; b.r = 0;
		b.sinking = false;
		b.moor = h.state === 'moored' ? { x: h.x, z: h.z, yaw: h.yaw } : null;
		this.state = h.state;
		this.integrity = 1;
		this.knocked = 0;
		this.leak = 0;
		this.sink = 0;
		this.goneT = 0;
		this.active = true;
		this.heave = 0; this.pitch = 0; this.roll = 0;
		this.pose( 0 );

	}

	dispose() {

		this.active = false;
		if ( this.group ) this.app.scene.remove( this.group );
		this.group = null;

	}

}
