import { Vector3 } from '../../engine/index.js';
import { Vessel } from './Vessel.js';
import { TowlineModel, contact } from './TowPhysics.js';
import { Towline } from './Towline.js';
import { TOWLINE, BOWLINE, BITT_NAMES } from './VesselTypes.js';
import { placeOutline } from './HullContact.js';
import { BUMP_FREE, BUMP_DMG, FENDER_FREE, FENDER_DMG } from './TugOps.js';
import { tonsForce } from './TugHUD.js';
import { HARBOUR, WORLD_RADIUS } from '../DangerZones.js';

// Water Tug: towing. game.towing is this object.
//
// Two lines (Phase 2): the towline from the tow hook on the stern, and a short bow line from a bitt on the
// foredeck. Either can be made fast to a vessel's bow or stern, or to a barge's or ship's shoulder and quarter
// bitts; both may be on the same vessel at once (push-pull on her side, or lashed alongside).
//
//   G          with a vessel's bitt in reach of a free line (TOWLINE.reach of the stern hook, BOWLINE.reach of the
//              bow bitt) and moving together: make that line fast. Nothing in reach and a line out: cast off.
//   hold Q     heave in on the winch (the towline; the bow line's capstan when it is the only line out). It
//              slows under load and stalls past its pull
//   hold Z     pay out
//
// The lines and every vessel are stepped inside the tug's own 120 Hz substeps (BoatController.preStep): each
// substep a line's tension pulls the tug (at its hook or bitt, eased toward the middle of the hull: a tug pivots
// under her tow) and the vessel (at her bitt), the hulls push apart where they touch (a tug pushes with her bow),
// and the vessels move. So a heavy tow takes the tug's whole pull to get going, carries on when the tug stops
// (and runs her down, if the tug isn't careful), and a line snatched taut from slack takes the shock. Past its
// breaking load it parts.
//
// Knocks: the tug's hull (TugOps.damageTug) and the vessels' integrity take damage from hull-on-hull contact
// past a gentle bump (a firmer one on the tug's fendered bow, where she pushes), from the dock and from running aground. Vessel.knocked keeps the knocks alone (the jobs'
// collision penalty).
//
// The vessels come from the jobs (JobBoard.js: spawn() / remove()).

const LEVER = 0.45; // how much of the tow post's lever arm aft of the middle the pull keeps
const RESPAWN_S = 45; // s after a vessel sinks
const _A = new Vector3();
const _B = new Vector3();
const _P = new Vector3();
const _fw = new Vector3();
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
		this.lines = []; // the TowlineModels made fast (+ .vessel, .end: her bitt, .at: 'stern' hook | 'bow' bitt)
		this.reachable = null; // the vessel with a bitt in reach of a free line
		this.reachEnd = null; // that bitt
		this.reachAt = null; // and the line: 'stern' | 'bow'
		this.reachRel = 0;
		this.ropes = { stern: new Towline( app.scene, app.camera ), bow: new Towline( app.scene, app.camera ) };
		this._bow = new Vector3();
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
		this._snap = { stern: null, bow: null }; // a parted line's vessel and bitt, while its ends whip
		this._groanArmed = true;
		this._env = { groundAt: ( x, z ) => app.terrainData.heightAt( x, z ), collide: null, outline: null };
		if ( app.boatCtl ) app.boatCtl.preStep = ( h ) => this.preStep( h );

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

		for ( const L of this.linesOn( v ) ) this.castOff( false, L );
		const i = this.vessels.indexOf( v );
		if ( i >= 0 ) this.vessels.splice( i, 1 );
		if ( this.ops.hud && this.ops.hud.forget ) this.ops.hud.forget( v );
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
		if ( this.linesOn( v ).length ) this.castOff( `${ v.name } is going down · the ${ this.lines.length > 1 ? 'lines are' : 'line is' } cut` );
		else if ( Math.hypot( v.body.x - cam.x, v.body.z - cam.z ) < 600 ) this.game.toast( `${ v.name } is going down`, 3000 );
		this.ops.sfx.play( v.pos, 'groan', 1.2 );
		if ( this.game.jobs ) this.game.jobs.onFounder( v );

	}

	// ---------------------------------------------------------------- the lines

	// the towline (the stern line) if it's out, else the bow line: the one the HUD and the guards ask about
	get line() {

		return this.lines.find( ( L ) => L.at === 'stern' ) || this.lines[ 0 ] || null;

	}

	lineAt( at ) {

		return this.lines.find( ( L ) => L.at === at ) || null;

	}

	linesOn( v ) {

		return this.lines.filter( ( L ) => L.vessel === v );

	}

	// the line under the most strain (its share of its breaking load)
	get mostStrained() {

		let best = null;
		for ( const L of this.lines ) if ( ! best || L.tension / L.mbl > best.tension / best.mbl ) best = L;
		return best;

	}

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

	// where a line leaves the tug (boat frame): the tow post on the stern, or the bow bitt on the foredeck
	mount( at = 'stern' ) {

		const ops = this.ops, hook = ops.mounts.hook;
		if ( at !== 'bow' ) return hook;
		return this._bow.set( 0, hook.y - 0.15, ( ops.hullHalf ? ops.hullHalf.l : 4.15 ) - 0.75 );

	}

	// that point on the tug's physics hull (world)
	hookWorld( out, at = 'stern' ) {

		return this.app.boatCtl.toWorld( this.mount( at ), out );

	}

	// where a line works on the tug (world): its hook or bitt's place along the keel eased toward the middle, at the
	// height of the centre of mass (a tug pivots under her tow; a pull from high up would roll her over). The line
	// is measured from here and pulls here, the same point, so it can only take energy out of the motion: a pull
	// at one point measured at another pumps it in when the tug swings.
	pullPoint( out, at = 'stern' ) {

		const bc = this.app.boatCtl, m = this.mount( at ), com = bc.com;
		return bc.toWorld( out.set( m.x, com.y, com.z + ( m.z - com.z ) * LEVER ), out );

	}

	// is a world point (x, z) on the tug's fendered bow (the forward part of her hull, where she pushes)?
	onBowFender( x, z ) {

		const bc = this.app.boatCtl, f = bc.forward( _fw );
		const fl = Math.hypot( f.x, f.z ) || 1;
		const along = ( ( x - bc.position.x ) * f.x + ( z - bc.position.z ) * f.z ) / fl;
		return along > ( this.ops.hullHalf ? this.ops.hullHalf.l : 4.15 ) - 1.6;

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

	// make a line fast: at ('stern' towline | 'bow' line) to vessel v's bitt `end`
	hitch( v, end, at = 'stern' ) {

		const old = this.lineAt( at );
		if ( old ) this.castOff( false, old );
		const A = this.pullPoint( _A, at );
		v.towPointWorld( end, _B );
		const d = Math.hypot( _B.x - A.x, _B.z - A.z );
		const bow = at === 'bow';
		const maxLength = bow ? BOWLINE.maxLength : this.maxLength;
		const line = new TowlineModel( { ...TOWLINE, mbl: this.mbl, minLength: bow ? BOWLINE.minLength : TOWLINE.minLength, maxLength, length: Math.min( maxLength, d + ( bow ? 0.5 : 1.5 ) ) } );
		line.vessel = v;
		line.end = end;
		line.at = at;
		this.lines.push( line );
		this.ropes[ at ].sag = 0.5;
		this._snap[ at ] = null;
		const wasMoored = !! v.body.moor;
		v.body.moor = null;
		v.state = 'towed';
		this._groanArmed = true;
		this.ops.sfx.play( A, 'clank', 1 );
		const both = this.lines.length > 1;
		this.game.toast( `${ bow ? 'Bow line' : 'Towline' } made fast to ${ v.name }'s ${ BITT_NAMES[ end ] || end }${ wasMoored ? ' · her moorings are cast off' : '' }${ both ? ' · two lines on: push ahead, pull astern' : ' · hold Q to heave in, Z to pay out · G casts off' }`, 4200 );
		if ( this.game.jobs ) this.game.jobs.onHitch( v );

	}

	// let a line go (which: one line, else all of them); msg: a toast; null: the usual one; false: none
	castOff( msg = null, which = null ) {

		const gone = which ? [ which ] : this.lines.slice();
		if ( ! gone.length ) return;
		if ( msg === null ) msg = gone.length > 1 ? 'Lines cast off' : `${ gone[ 0 ].at === 'bow' ? 'Bow line' : 'Towline' } cast off`;
		this.lines = this.lines.filter( ( L ) => ! gone.includes( L ) );
		for ( const L of gone ) {

			const v = L.vessel;
			if ( v.state === 'towed' && ! this.linesOn( v ).length ) v.state = 'adrift';

		}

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
		// ---- the lines
		for ( const L of this.lines ) {

			if ( L.snapped || ! L.vessel.active || L.vessel.state === 'sinking' ) continue;
			const v = L.vessel, t = v.tow[ L.end ];
			const A = this.pullPoint( _A, L.at );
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
				if ( v.goneT > RESPAWN_S && v.home && ! v.job ) v.respawn();
				continue;

			}

			v.update( dt );
			if ( v.state !== 'sinking' ) {

				if ( this.linesOn( v ).length ) v.state = 'towed';
				else if ( v.body.moor ) v.state = 'moored';
				else v.state = v.body.ground > 0.15 ? 'aground' : 'adrift';

			}

			this.nearDock( v, C );
			const far = Math.hypot( v.body.x - v.home.x, v.body.z - v.home.z ) > 900;
			const awayFromTug = Math.hypot( v.body.x - bc.position.x, v.body.z - bc.position.z ) > 400;
			if ( ( far && awayFromTug && v.state !== 'towed' && ! v.job ) || ! v.body.isFinite() ) v.respawn();

		}

		// ---- knocks from the substeps
		this.knocks();

		// ---- the lines: parted, gone down with their tow, or the tug jumped (reset to her berth)
		for ( const L of this.lines.slice() ) {

			const v = L.vessel, name = L.at === 'bow' ? 'bow line' : 'towline';
			if ( L.snapped ) {

				const A = this.postVisual( _A, L.at ), B = v.towPointVisual( L.end, _B );
				this.ropes[ L.at ].part( A, B, L.length );
				this._snap[ L.at ] = { v, end: L.end };
				ops.sfx.play( _w.lerpVectors( A, B, 0.5 ), 'snap', 1.3 );
				this.castOff( `The ${ name } parted! ${ tonsForce( L.snapT || L.mbl ).toFixed( 1 ) } t on a ${ tonsForce( L.mbl ).toFixed( 1 ) } t line`, L );

			} else if ( ! v.active ) this.castOff( false, L );
			else {

				const A = this.pullPoint( _A, L.at ), B = v.towPointWorld( L.end, _B );
				if ( Math.hypot( A.x - B.x, A.z - B.z ) > L.maxLength * 1.5 + 20 ) this.castOff( `The ${ name } was let go`, L );

			}

		}

		// ---- the winch (the towline; the bow line's capstan when it is the only line out), and the lines' sounds
		const line = this.line;
		for ( const L of this.lines ) L.winch = 0;
		if ( line ) {

			line.winch = aboard ? ( inp.down( 'KeyQ' ) ? 1 : inp.down( 'KeyZ' ) ? - 1 : 0 ) : 0;
			// two lines out: the bow line tends itself (a constant-tension capstan), taking in the slack as the tug
			// pushes in, so going astern doesn't snatch it
			const bow = this.lineAt( 'bow' );
			if ( bow && bow !== line && bow.dist < bow.length - 0.3 && bow.length > bow.minLength ) bow.winch = 1;
			if ( line.moved > 0.3 ) {

				line.moved = 0;
				ops.sfx.play( this.hookWorld( _A, line.at ), 'tick', 0.7 );

			}

			const L = this.mostStrained, r = L.tension / L.mbl;
			if ( r > 0.6 && this._groanArmed ) {

				this._groanArmed = false;
				ops.sfx.play( this.hookWorld( _A, L.at ), 'groan', 0.6 + r * 0.6 );

			} else if ( r < 0.4 ) this._groanArmed = true;

		}

		// ---- what's in reach of the tow post, and G
		this.updateReach( aboard );
		if ( aboard && inp.hit( 'KeyG' ) ) {

			if ( this.reachable ) {

				const trawl = this.game.trawl;
				if ( trawl && trawl.state !== 'stowed' ) this.game.toast( 'Haul in the trawl net (N) before you take a tow', 2600 );
				else if ( this.reachRel > TOWLINE.relSpeed ) this.game.toast( `Too fast to get a line across · match her speed`, 2200 );
				else this.hitch( this.reachable, this.reachEnd, this.reachAt );

			} else if ( this.lines.length ) this.castOff();

		}

		if ( p.mode !== 'boat' && p.mode !== 'deck' ) for ( const L of this.lines ) L.winch = 0;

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
			const fender = ! e.a && this.onBowFender( e.x, e.z ), free = fender ? FENDER_FREE : BUMP_FREE;
			if ( sp <= free || s - lastT < 0.5 ) continue;
			this._dmgT.set( e.key, s );
			const over = sp - free, soft = fender ? FENDER_DMG : 1;
			_n.set( e.nx, 0, e.nz );
			ops.fx.hit( at, _n, Math.min( 1, over / 3 ) );
			if ( ! e.a ) {

				// the tug against a vessel: the bigger she is, the harder the knock
				const k = Math.min( 1.8, Math.max( 0.7, Math.sqrt( e.b.def.mass / 40000 ) ) );
				ops.damageTug( over * BUMP_DMG * k * soft, at, _n );
				e.b.damage( over * e.b.def.dmgK * soft );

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
			// (only once she is on your line: a boat that drifts aground on her own is not your knock)
			if ( gh > 1 && this.linesOn( v ).length ) v.damage( ( gh - 1 ) * v.def.dmgK * 1.5 );
			if ( gh > 1 && this.linesOn( v ).length ) this.game.toast( `${ v.name } has touched bottom!`, 2000 );

		}

	}

	// the nearest bitt in reach of a free line (a second line only to the vessel the first is on)
	updateReach( aboard ) {

		this.reachable = null;
		this.reachEnd = null;
		this.reachAt = null;
		if ( ! aboard || this.lines.length >= 2 ) return;
		const on = this.lines.length ? this.lines[ 0 ].vessel : null;
		let best = Infinity;
		for ( const at of [ 'stern', 'bow' ] ) {

			if ( this.lineAt( at ) ) continue;
			const reach = at === 'bow' ? BOWLINE.reach : TOWLINE.reach;
			const A = this.hookWorld( _A, at );
			this.tugVel( A, _vA );
			for ( const v of this.vessels ) {

				if ( ! v.active || v.done || v.state === 'sinking' || ( on && v !== on ) ) continue;
				if ( Math.hypot( v.body.x - A.x, v.body.z - A.z ) > v.radius + reach ) continue;
				for ( const end of Object.keys( v.tow ) ) {

					if ( this.lines.some( ( L ) => L.vessel === v && L.end === end ) ) continue;
					v.towPointWorld( end, _B );
					const d = Math.hypot( _B.x - A.x, _B.z - A.z );
					const score = d / reach; // the closest for its line's reach
					if ( d >= reach || score >= best ) continue;
					best = score;
					this.reachable = v;
					this.reachEnd = end;
					this.reachAt = at;
					v.body.pointVel( _B.x, _B.z, _vB );
					this.reachRel = Math.hypot( _vA.x - _vB.x, _vA.z - _vB.z );

				}

			}

		}

	}

	// the prompt (late in the frame, after the others: Game.update)
	prompt() {

		const p = this.app.player, ops = this.ops;
		if ( ! ops.aboard || ops.dead ) return;
		// over the helm's own "Leave helm" line and the harbour services one at the helm (soft), not over others
		if ( p.prompt && ! p.prompt.soft && ! ( p.prompt.key === 'E' && /^Leave helm/.test( p.prompt.text || '' ) ) ) return;
		if ( this.reachable ) {

			const v = this.reachable, line = this.reachAt === 'bow' ? 'bow line' : 'towline';
			p.prompt = this.reachRel > TOWLINE.relSpeed
				? { key: 'G', text: `${ v.name } · too fast to pass a line` }
				: { key: 'G', text: `Make your ${ line } fast to ${ v.name }'s ${ BITT_NAMES[ this.reachEnd ] || this.reachEnd }` };

		} else if ( this.lines.length ) {

			p.prompt = this.lines.length > 1
				? { key: 'G', text: 'Cast off both lines   ·   push ahead, pull astern   ·   Q / Z the towline' }
				: { key: 'G', text: `Cast off   ·   hold Q heave in   ·   hold Z pay out${ this.line.at === 'bow' ? '   (the bow line)' : '' }` };

		}

	}

	// where a line leaves the tug as drawn (world): the top of the tow post, or the bow bitt
	postVisual( out, at = 'stern' ) {

		const boat = this.app.boat.group;
		boat.updateWorldMatrix( true, false );
		return boat.localToWorld( out.copy( this.mount( at ) ).add( _n.set( 0, - 0.06, 0 ) ) );

	}

	// late in the frame (Game.lateUpdate), from the boats' final poses: the ropes
	lateUpdate() {

		const bc = this.app.boatCtl;
		for ( const at of [ 'stern', 'bow' ] ) {

			const L = this.lineAt( at ), rope = this.ropes[ at ], snap = this._snap[ at ];
			if ( L ) {

				const v = L.vessel;
				const A = this.postVisual( _A, at ), B = v.towPointVisual( L.end, _B );
				rope.draw( A, B, L, bc.position.y, v.heave, this._dt );

			} else if ( rope.snap && snap ) {

				const A = this.postVisual( _A, at ), B = snap.v.towPointVisual( snap.end, _B );
				rope.drawParted( A, B, bc.position.y, snap.v.heave, this._dt );

			} else {

				this._snap[ at ] = null;
				rope.hide();

			}

		}

	}

}
