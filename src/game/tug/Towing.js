import { Vector3 } from '../../engine/index.js';
import { Vessel } from './Vessel.js';
import { TowlineModel, contact } from './TowPhysics.js';
import { Towline } from './Towline.js';
import { TOWLINE } from './VesselTypes.js';
import { placeOutline } from './HullContact.js';
import { BUMP_FREE, BUMP_DMG } from './TugOps.js';
import { tonsForce } from './TugHUD.js';
import { HARBOUR, WORLD_RADIUS } from '../DangerZones.js';

// Water Tug: towing. game.towing is this object.
//
//   G          alongside a vessel's bow or stern (within TOWLINE.reach of the tow post, moving together): make
//              the towline fast; with a line on: cast it off
//   hold Q     heave in on the winch (slower under load; it stalls past its pull)
//   hold Z     pay out
//
// The line and every vessel are stepped inside the tug's own 120 Hz substeps (BoatController.preStep): each
// substep the towline's tension pulls the tug (at its tow post, through the hull's middle: a tug pivots under
// its tow) and the vessel (at its bitts), the hulls push apart where they touch, and the vessels move. So a
// heavy tow takes the tug's whole pull to get going, carries on when the tug stops (and runs her down, if
// the tug isn't careful), and a line snatched taut from slack takes the shock. Past its breaking load it parts.
//
// Knocks: the tug's hull (TugOps.damageTug) and the vessels' integrity take damage from hull-on-hull contact
// past a gentle bump, from the dock and from running aground.
//
// Phase 1: a sandbox of vessels around the harbour approaches (moored barges, a freighter at anchor, boats
// broken down and adrift) that come back where they were after they sink or drift far off. Phase 2's jobs
// spawn and clear their own through spawn() / remove().

export const SANDBOX = [
	{ type: 'flat', x: 105, z: 95, yaw: 0.2, state: 'moored' },
	{ type: 'barge', x: 10, z: 150, yaw: - 0.35, state: 'moored' },
	{ type: 'freighter', x: 70, z: 330, yaw: 1.25, state: 'moored' },
	{ type: 'launch', x: - 140, z: 250, yaw: 2.2, state: 'adrift' },
	{ type: 'sportfisher', x: 230, z: 220, yaw: - 1.0, state: 'adrift' },
	{ type: 'trawler', x: - 30, z: 430, yaw: 0.6, state: 'adrift' },
];

const LEVER = 0.45; // how much of the tow post's lever arm aft of the middle the pull keeps
const RESPAWN_S = 45; // s after a vessel sinks
const _A = new Vector3();
const _B = new Vector3();
const _P = new Vector3();
const _com = new Vector3();
const _w = new Vector3();
const _n = new Vector3();
const _vA = { x: 0, z: 0 };
const _vB = { x: 0, z: 0 };
const _pB = { x: 0, z: 0 };
const _tmp = new Vector3();

export class Towing {

	constructor( game ) {

		this.game = game;
		const app = this.app = game.app;
		this.ops = game.ops;
		this.state = game.state;
		this.vessels = [];
		this.line = null; // the TowlineModel while a tow is on (+ .vessel, .end)
		this.reachable = null; // the vessel whose bow or stern is in reach of the tow post
		this.reachEnd = null;
		this.reachRel = 0;
		this.rope = new Towline( app.scene, app.camera );
		this.time = 0;
		this._dt = 0;
		this._slotN = 0;
		this._step = 0;
		this._ext = [];
		this._extN = 0;
		this._touch = new Map(); // pair key -> the last substep they were touching
		this._events = []; // hull knocks this frame (from the substeps)
		this._dmgT = new Map(); // pair key -> time of its last knock (no damage twice a moment)
		this._tugPoly = [];
		this._snapVessel = null;
		this._snapEnd = null;
		this._groanArmed = true;
		this._env = { groundAt: ( x, z ) => app.terrainData.heightAt( x, z ), collide: null, outline: null };
		if ( app.boatCtl ) app.boatCtl.preStep = ( h ) => this.preStep( h );
		for ( const s of SANDBOX ) this.spawn( s.type, s );

	}

	// ---------------------------------------------------------------- vessels

	allocSlots( n ) {

		const q = this.app.query;
		if ( ! q ) return - 1;
		try {

			return q.allocate( 'vessel' + ( ++ this._slotN ), n );

		} catch ( e ) {

			return - 1; // (out of water queries: she bobs on a sine instead)

		}

	}

	// a vessel of typeId near (x, z): moved to the nearest open water deep enough for her
	spawn( typeId, { x = 0, z = 0, yaw = 0, state = 'moored', name = null } = {} ) {

		const v = new Vessel( this, typeId, { x, z, yaw, state, name } );
		const p = this.findWater( v, x, z, yaw );
		v.body.x = p.x;
		v.body.z = p.z;
		v.home.x = p.x;
		v.home.z = p.z;
		if ( v.body.moor ) {

			v.body.moor.x = p.x;
			v.body.moor.z = p.z;

		}

		v.pos.set( p.x, 0, p.z );
		v.pose( 0 );
		this.vessels.push( v );
		return v;

	}

	remove( v ) {

		if ( this.line && this.line.vessel === v ) this.castOff( null );
		const i = this.vessels.indexOf( v );
		if ( i >= 0 ) this.vessels.splice( i, 1 );
		v.dispose();

	}

	// open water for vessel v near (x, z): deep enough under all of her, clear of the dock, the berth and other hulls
	findWater( v, x, z, yaw ) {

		const app = this.app, T = app.terrainData, C = app.colliders, def = v.def;
		const s = Math.sin( yaw ), c = Math.cos( yaw );
		const berth = app.boatCtl ? app.boatCtl.berth.position : null;
		const ok = ( cx, cz ) => {

			if ( Math.hypot( cx - HARBOUR.x, cz - HARBOUR.z ) > WORLD_RADIUS - 150 ) return false;
			if ( berth && Math.hypot( cx - berth.x, cz - berth.z ) < v.radius + 30 ) return false;
			for ( const o of this.vessels ) if ( o.active && Math.hypot( o.body.x - cx, o.body.z - cz ) < o.radius + v.radius + 12 ) return false;
			for ( const [ ax, az ] of [ [ 0, 0 ], [ 1, 1 ], [ - 1, 1 ], [ 1, - 1 ], [ - 1, - 1 ], [ 0, 1.2 ], [ 0, - 1.2 ], [ 1.5, 0 ], [ - 1.5, 0 ] ] ) {

				const lx = ax * def.beam / 2 * 1.3, lz = az * def.length / 2 * 1.1;
				const px = cx + lx * c + lz * s, pz = cz - lx * s + lz * c;
				if ( T && - T.heightAt( px, pz ) < def.draft + 1.5 ) return false;
				if ( C && C.resolveCapsule( _tmp.set( px, - 0.9, pz ), 3, 6, 0, true ) ) return false;

			}

			return true;

		};

		if ( ok( x, z ) ) return { x, z };
		for ( let ring = 1; ring <= 40; ring ++ ) for ( let k = 0; k < 16; k ++ ) {

			const a = k / 16 * Math.PI * 2 + ring * 0.7, r = ring * 12;
			const px = x + Math.cos( a ) * r, pz = z + Math.sin( a ) * r;
			if ( ok( px, pz ) ) return { x: px, z: pz };

		}

		return { x, z };

	}

	// a vessel going down: anything on the line is cut loose
	onFounder( v ) {

		const cam = this.app.camera.position;
		if ( this.line && this.line.vessel === v ) this.castOff( `${ v.name } is going down · the towline is cut` );
		else if ( Math.hypot( v.body.x - cam.x, v.body.z - cam.z ) < 600 ) this.game.toast( `${ v.name } is going down`, 3000 );
		this.ops.sfx.play( v.pos, 'groan', 1.2 );

	}

	// ---------------------------------------------------------------- the line

	get mbl() {

		return TOWLINE.mbl * ( this.state.stats.lineMul || 1 );

	}

	get maxLength() {

		return TOWLINE.maxLength * ( this.state.stats.lineLenMul || 1 );

	}

	get tugMass() {

		const bc = this.app.boatCtl;
		return bc.mass * ( 1 + bc.addedMass.z ) * ( bc.handling && bc.handling.mass || 1 );

	}

	// the tow post on the tug's physics hull (world)
	hookWorld( out ) {

		return this.app.boatCtl.toWorld( this.ops.mounts.hook, out );

	}

	// where the line works on the tug (world): the tow post's place along the keel eased toward the middle, at the
	// height of the centre of mass (a tug pivots under her tow; a pull from high up would roll her over). The line
	// is measured from here and pulls here, the same point, so it can only take energy out of the motion: a pull
	// at one point measured at another pumps it in when the tug swings.
	pullPoint( out ) {

		const bc = this.app.boatCtl, hook = this.ops.mounts.hook, com = bc.com;
		return bc.toWorld( out.set( hook.x, com.y, com.z + ( hook.z - com.z ) * LEVER ), out );

	}

	// the velocity of a world point on the tug (x, z)
	tugVel( p, out ) {

		const bc = this.app.boatCtl, w = bc.angular;
		const com = bc.toWorld( bc.com, _com );
		const rx = p.x - com.x, ry = p.y - com.y, rz = p.z - com.z;
		out.x = bc.velocity.x + w.y * rz - w.z * ry;
		out.z = bc.velocity.z + w.x * ry - w.y * rx;
		return out;

	}

	hitch( v, end ) {

		const A = this.pullPoint( _A );
		v.towPointWorld( end, _B );
		const d = Math.hypot( _B.x - A.x, _B.z - A.z );
		const line = new TowlineModel( { ...TOWLINE, mbl: this.mbl, maxLength: this.maxLength, length: d + 1.5 } );
		line.vessel = v;
		line.end = end;
		this.line = line;
		this.rope.sag = 0.5;
		const wasMoored = !! v.body.moor;
		v.body.moor = null;
		v.state = 'towed';
		this._groanArmed = true;
		this.ops.sfx.play( A, 'clank', 1 );
		this.game.toast( `Made fast to ${ v.name }'s ${ end }${ wasMoored ? ' · her moorings are cast off' : '' } · hold Q to heave in, Z to pay out · G casts off`, 4200 );

	}

	// let the line go (msg: a toast, or none)
	castOff( msg = 'Towline cast off' ) {

		const L = this.line;
		if ( ! L ) return;
		this.line = null;
		const v = L.vessel;
		if ( v.state === 'towed' ) v.state = 'adrift';
		if ( msg ) this.game.toast( msg, 2600 );

	}

	_pushExt( fx, fy, fz, p ) {

		const e = this._ext[ this._extN ] || ( this._ext[ this._extN ] = { f: new Vector3(), p: new Vector3() } );
		this._extN ++;
		e.f.set( fx, fy, fz );
		e.p.copy( p );
		this.app.boatCtl.ext.push( e );

	}

	// ---------------------------------------------------------------- the substep (BoatController.preStep)

	preStep( h ) {

		const app = this.app, bc = app.boatCtl, ops = this.ops;
		this._extN = 0;
		this._step ++;
		const L = this.line;
		// ---- the towline
		if ( L && ! L.snapped && L.vessel.active && L.vessel.state !== 'sinking' ) {

			const v = L.vessel, t = v.tow[ L.end ];
			const A = this.pullPoint( _A );
			v.body.toWorld( t.x, t.z, _pB );
			this.tugVel( A, _vA );
			v.body.pointVel( _pB.x, _pB.z, _vB );
			const T = L.step( h, A.x, A.z, _pB.x, _pB.z, _vA.x, _vA.z, _vB.x, _vB.z, this.tugMass, v.body.massAlong( L.nx, L.nz ) );
			if ( T > 0 ) {

				this._pushExt( L.nx * T, 0, L.nz * T, A );
				v.body.addForceAt( - L.nx * T, - L.nz * T, _pB.x, _pB.z );

			}

		}

		// ---- hulls touching: the tug and the vessels, the vessels with each other
		const tug = placeOutline( ops.outline, bc.position.x, bc.position.z, bc.getYaw(), this._tugPoly );
		const tugR = Math.hypot( ops.hullHalf.w, ops.hullHalf.l );
		const tm = this.tugMass;
		const V = this.vessels;
		for ( let i = 0; i < V.length; i ++ ) {

			const v = V[ i ];
			if ( ! v.active || v.sink > v.def.freeboard ) continue;
			v._placed = false;
			const dx = bc.position.x - v.body.x, dz = bc.position.z - v.body.z;
			if ( dx * dx + dz * dz > ( tugR + v.radius + 0.5 ) ** 2 ) continue;
			v._placed = true;
			const hit = contact( tug, v.placed() );
			if ( hit ) this._contact( hit, null, v, tm, 'tug:' + v.id );

		}

		for ( let i = 0; i < V.length; i ++ ) for ( let j = i + 1; j < V.length; j ++ ) {

			const a = V[ i ], b = V[ j ];
			if ( ! a.active || ! b.active || a.sink > a.def.freeboard || b.sink > b.def.freeboard ) continue;
			const dx = a.body.x - b.body.x, dz = a.body.z - b.body.z;
			if ( dx * dx + dz * dz > ( a.radius + b.radius + 0.5 ) ** 2 ) continue;
			const hit = contact( a._placed ? a.poly : a.placed(), b.placed() );
			if ( hit ) this._contact( hit, a, b, 0, a.id + ':' + b.id );

		}

		// ---- the vessels move
		const env = this._env;
		for ( const v of V ) {

			if ( ! v.active ) continue;
			env.collide = v.collider || null;
			env.outline = v.collider ? v.dockShape : null;
			v.body.step( h, env );

		}

	}

	// a penalty force pushing A (the tug when a is null) and B apart at the contact, with friction along it
	_contact( hit, a, b, tugM, key ) {

		const bc = this.app.boatCtl;
		const nx = hit.nx, nz = hit.nz;
		const mA = a ? a.body.massAlong( nx, nz ) : tugM, mB = b.body.massAlong( nx, nz );
		const mr = mA * mB / ( mA + mB );
		if ( a ) a.body.pointVel( hit.x, hit.z, _vA );
		else this.tugVel( _P.set( hit.x, bc.toWorld( bc.com, _com ).y, hit.z ), _vA );
		b.body.pointVel( hit.x, hit.z, _vB );
		const rvx = _vA.x - _vB.x, rvz = _vA.z - _vB.z;
		const rel = rvx * nx + rvz * nz; // < 0: closing
		const k = mr * 140, c = 2 * 0.6 * Math.sqrt( k * mr );
		const F = Math.max( 0, k * hit.depth - c * rel );
		// friction along the contact (regularised so a resting contact doesn't jitter)
		const tx = rvx - rel * nx, tz = rvz - rel * nz, ts = Math.hypot( tx, tz );
		const fr = ts > 1e-4 ? Math.min( 0.25 * F, ts * mr * 4 ) / ts : 0;
		const fx = nx * F - tx * fr, fz = nz * F - tz * fr;
		if ( a ) a.body.addForceAt( fx, fz, hit.x, hit.z );
		else this._pushExt( fx, 0, fz, _P );
		b.body.addForceAt( - fx, - fz, hit.x, hit.z );
		// a new contact: how hard they met (damage and sounds, Towing.update)
		const last = this._touch.get( key );
		this._touch.set( key, this._step );
		if ( last === undefined || last < this._step - 2 ) this._events.push( { a, b, key, speed: Math.max( 0, - rel ), x: hit.x, z: hit.z, nx, nz, grind: 0 } );
		else if ( ts > 0.8 && ! this._events.some( ( e ) => e.key === key ) ) this._events.push( { a, b, key, speed: 0, x: hit.x, z: hit.z, nx, nz, grind: ts } );

	}

	// ---------------------------------------------------------------- per frame

	update( dt ) {

		const app = this.app, ops = this.ops, inp = app.input, p = app.player, bc = app.boatCtl;
		this.time += dt;
		this._dt = dt;
		const aboard = ops.aboard && ! ops.dead;

		// ---- the vessels: pose, state, the dock near them, coming back after sinking or drifting far off
		const C = app.colliders;
		for ( const v of this.vessels ) {

			if ( ! v.active ) {

				v.goneT += dt;
				if ( v.goneT > RESPAWN_S && v.home ) v.respawn();
				continue;

			}

			v.update( dt );
			if ( v.state !== 'sinking' ) {

				if ( this.line && this.line.vessel === v ) v.state = 'towed';
				else if ( v.body.moor ) v.state = 'moored';
				else v.state = v.body.ground > 0.15 ? 'aground' : 'adrift';

			}

			this.nearDock( v, C );
			const far = Math.hypot( v.body.x - v.home.x, v.body.z - v.home.z ) > 900;
			const awayFromTug = Math.hypot( v.body.x - bc.position.x, v.body.z - bc.position.z ) > 400;
			if ( ( far && awayFromTug && v.state !== 'towed' ) || ! v.body.isFinite() ) v.respawn();

		}

		// ---- knocks from the substeps
		this.knocks();

		// ---- the line: parted, gone down with its tow, or the tug jumped (reset to her berth)
		const L = this.line;
		if ( L ) {

			const v = L.vessel;
			if ( L.snapped ) {

				const A = this.postVisual( _A ), B = v.towPointVisual( L.end, _B );
				this.rope.part( A, B, L.length );
				this._snapVessel = v;
				this._snapEnd = L.end;
				ops.sfx.play( _w.lerpVectors( A, B, 0.5 ), 'snap', 1.3 );
				this.castOff( `The towline parted! ${ tonsForce( L.snapT || L.mbl ).toFixed( 1 ) } t on a ${ tonsForce( L.mbl ).toFixed( 1 ) } t line` );

			} else if ( ! v.active ) this.castOff( null );
			else {

				const A = this.pullPoint( _A ), B = v.towPointWorld( L.end, _B );
				if ( Math.hypot( A.x - B.x, A.z - B.z ) > L.maxLength * 1.5 + 20 ) this.castOff( 'The towline was let go' );

			}

		}

		// ---- the winch, and the line's sounds
		const line = this.line;
		if ( line ) {

			line.winch = aboard ? ( inp.down( 'KeyQ' ) ? 1 : inp.down( 'KeyZ' ) ? - 1 : 0 ) : 0;
			if ( line.moved > 0.3 ) {

				line.moved = 0;
				ops.sfx.play( this.hookWorld( _A ), 'tick', 0.7 );

			}

			const r = line.tension / line.mbl;
			if ( r > 0.6 && this._groanArmed ) {

				this._groanArmed = false;
				ops.sfx.play( this.hookWorld( _A ), 'groan', 0.6 + r * 0.6 );

			} else if ( r < 0.4 ) this._groanArmed = true;

		}

		// ---- what's in reach of the tow post, and G
		this.updateReach( aboard );
		if ( aboard && inp.hit( 'KeyG' ) ) {

			if ( this.line ) this.castOff();
			else if ( this.reachable ) {

				const trawl = this.game.trawl;
				if ( trawl && trawl.state !== 'stowed' ) this.game.toast( 'Haul in the trawl net (N) before you take a tow', 2600 );
				else if ( this.reachRel > TOWLINE.relSpeed ) this.game.toast( `Too fast to get a line across · match her speed`, 2200 );
				else this.hitch( this.reachable, this.reachEnd );

			}

		}

		if ( p.mode !== 'boat' && p.mode !== 'deck' && this.line ) this.line.winch = 0;

	}

	// the dock's solid parts near a vessel (only those are tested in the substeps)
	nearDock( v, C ) {

		v.collider = null;
		if ( ! C ) return;
		const R = v.radius + 4, x = v.body.x, z = v.body.z;
		const boxes = v._boxes || ( v._boxes = [] ), cyls = v._cyls || ( v._cyls = [] );
		boxes.length = 0;
		cyls.length = 0;
		for ( const b of C.boxes ) if ( b.solid && Math.abs( b.center.x - x ) < b.radius + R && Math.abs( b.center.z - z ) < b.radius + R ) boxes.push( b );
		for ( const c of C.cylinders ) if ( Math.abs( c.x - x ) < c.radius + R && Math.abs( c.z - z ) < c.radius + R ) cyls.push( c );
		if ( ! boxes.length && ! cyls.length ) return;
		const sub = v._sub || ( v._sub = Object.create( C ) );
		sub.boxes = boxes;
		sub.cylinders = cyls;
		const top = Math.min( 3, v.def.freeboard ) + 0.9;
		v.collider = v._collide || ( v._collide = ( pt ) => {

			_n.set( pt.x, - 0.9, pt.z );
			if ( ! sub.resolveCapsule( _n, 0.3, top, 0, true ) ) return false;
			pt.x = _n.x;
			pt.z = _n.z;
			return true;

		} );

	}

	// damage and sounds for the hull knocks the substeps found, and for running aground
	knocks() {

		const ops = this.ops, s = this.time;
		for ( const e of this._events ) {

			const at = _w.set( e.x, 0.9, e.z );
			if ( e.grind ) {

				if ( ( this._grindT || 0 ) < s ) {

					this._grindT = s + 0.45;
					ops.sfx.play( at, 'grind', Math.min( 1, e.grind / 2.5 ) * 0.7 );

				}

				continue;

			}

			const sp = e.speed;
			if ( sp < 0.25 ) continue;
			ops.sfx.play( at, sp > 2.2 ? 'crunch' : 'bump', Math.min( 1.3, 0.3 + sp / 3 ) );
			const lastT = this._dmgT.get( e.key ) || - 9;
			if ( sp <= BUMP_FREE || s - lastT < 0.5 ) continue;
			this._dmgT.set( e.key, s );
			const over = sp - BUMP_FREE;
			_n.set( e.nx, 0, e.nz );
			ops.fx.hit( at, _n, Math.min( 1, over / 3 ) );
			if ( ! e.a ) {

				// the tug against a vessel: the bigger she is, the harder the knock
				const k = Math.min( 1.8, Math.max( 0.7, Math.sqrt( e.b.def.mass / 40000 ) ) );
				ops.damageTug( over * BUMP_DMG * k, at, _n );
				e.b.damage( over * e.b.def.dmgK );

			} else {

				e.a.damage( over * e.a.def.dmgK );
				e.b.damage( over * e.b.def.dmgK );

			}

		}

		this._events.length = 0;
		// running aground or into the dock
		for ( const v of this.vessels ) {

			const gh = v.body.groundHit;
			v.body.groundHit = 0;
			if ( ! v.active || gh < 0.6 ) continue;
			if ( ( v._groundT || 0 ) > s ) continue;
			v._groundT = s + 0.8;
			ops.sfx.play( v.pos, 'grind', Math.min( 1.2, gh / 2 ) );
			ops.fx.dust( v.group.localToWorld( _w.set( 0, 0.2, v.def.length * 0.45 ) ), Math.min( 1, gh / 3 ) );
			if ( gh > 1 ) v.damage( ( gh - 1 ) * v.def.dmgK * 1.5 );
			if ( this.line && this.line.vessel === v && gh > 1 ) this.game.toast( `${ v.name } has touched bottom!`, 2000 );

		}

	}

	updateReach( aboard ) {

		this.reachable = null;
		this.reachEnd = null;
		if ( this.line || ! aboard ) return;
		const A = this.hookWorld( _A );
		this.tugVel( A, _vA );
		let best = TOWLINE.reach;
		for ( const v of this.vessels ) {

			if ( ! v.active || v.state === 'sinking' ) continue;
			if ( Math.hypot( v.body.x - A.x, v.body.z - A.z ) > v.radius + TOWLINE.reach ) continue;
			for ( const end of [ 'bow', 'stern' ] ) {

				v.towPointWorld( end, _B );
				const d = Math.hypot( _B.x - A.x, _B.z - A.z );
				if ( d >= best ) continue;
				best = d;
				this.reachable = v;
				this.reachEnd = end;
				v.body.pointVel( _B.x, _B.z, _vB );
				this.reachRel = Math.hypot( _vA.x - _vB.x, _vA.z - _vB.z );

			}

		}

	}

	// the prompt (late in the frame, after the others: Game.update)
	prompt() {

		const p = this.app.player, ops = this.ops;
		if ( ! ops.aboard || ops.dead ) return;
		if ( p.prompt && ! ( p.prompt.key === 'E' && /^Leave helm/.test( p.prompt.text || '' ) ) ) return;
		if ( this.line ) p.prompt = { key: 'G', text: 'Cast off   ·   hold Q heave in   ·   hold Z pay out' };
		else if ( this.reachable ) {

			const v = this.reachable;
			p.prompt = this.reachRel > TOWLINE.relSpeed
				? { key: 'G', text: `${ v.name } · too fast to pass a line` }
				: { key: 'G', text: `Make fast to ${ v.name }'s ${ this.reachEnd }` };

		}

	}

	// the top of the tow post on the tug as drawn (world)
	postVisual( out ) {

		const boat = this.app.boat.group;
		boat.updateWorldMatrix( true, false );
		return boat.localToWorld( out.copy( this.ops.mounts.hook ).add( _n.set( 0, - 0.06, 0 ) ) );

	}

	// late in the frame (Game.lateUpdate), from the boats' final poses: the rope
	lateUpdate() {

		const L = this.line, bc = this.app.boatCtl;
		if ( L ) {

			const v = L.vessel;
			const A = this.postVisual( _A ), B = v.towPointVisual( L.end, _B );
			this.rope.draw( A, B, L, bc.position.y, v.heave, this._dt );

		} else if ( this.rope.snap && this._snapVessel ) {

			const v = this._snapVessel;
			const A = this.postVisual( _A ), B = v.towPointVisual( this._snapEnd, _B );
			this.rope.drawParted( A, B, bc.position.y, v.heave, this._dt );

		} else this.rope.hide();

	}

}
