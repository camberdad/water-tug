// Water Tug: the physics of towing, with no renderer in it (the node tests drive it headless).
//
//   Hull2D        a vessel as a planar rigid body (x, z, heading; surge, sway, yaw rate) with a ship's
//                 hydrodynamics: surge resistance (0.5 rho S Ct u|u|), sideways strips along the keel with
//                 cross-flow drag and hull lift (weighted aft by the skegs: directional stability), the Munk
//                 moment, added mass (x1.08 in surge, x1.9 in sway, +60% yaw inertia), wave forces from the
//                 water slope under it, wind, mooring lines, grounding on the sea floor (friction capped so a
//                 tug can drag her off) and the dock's solid parts.
//   TowlineModel  the hawser between the tug's hook and a vessel's tow point: an elastic nylon line that
//                 only pulls (slack below its length, no push), stiffness from its breaking load and how far it
//                 stretches before it parts (k = MBL / (strain_break x length), so a short line is stiff and
//                 snatches hard, a long one is springy), damped; the winch heaves in (slowing under load,
//                 stalling past its pull) and pays out; past its breaking load for a moment, or far past it
//                 at once, it parts.
//   contact       hull-to-hull penalty forces between two convex outlines (HullContact's separating axis)
//
// Frames: forward = (sin yaw, 0, cos yaw), port = (cos yaw, 0, -sin yaw) (+x is port in the boat frame).
// Torque about +y: rz Fx - rx Fz; the velocity of a point: v + r (rz, -rx).

import { hullContact } from './HullContact.js';

export const RHO = 1025;
export const GRAV = 9.81;

const STRIPS = 8;
const PROBES = [ [ 0, 0.96 ], [ 0.6, 0.6 ], [ - 0.6, 0.6 ], [ 0.9, 0 ], [ - 0.9, 0 ], [ 0.85, - 0.95 ], [ - 0.85, - 0.95 ] ]; // x / half beam, z / half length

export class Hull2D {

	constructor( type, { x = 0, z = 0, yaw = 0 } = {} ) {

		this.type = type;
		const L = this.L = type.length, B = this.B = type.beam, T = this.T = type.draft;
		this.M = type.mass;
		this.S = type.wetted || L * ( B + 2 * T ) * 0.92; // wetted surface
		this.Iz = this.M * ( L * L + B * B ) / 12;
		this.mu = 1.08; // added mass in surge
		this.mv = 1.9; // in sway
		this.mr = 1.6; // added yaw inertia
		this.x = x; this.z = z; this.yaw = yaw;
		this.vx = 0; this.vz = 0; this.r = 0;
		// the forces gathered for this step (world, N; torque N m about +y)
		this.fx = 0; this.fz = 0; this.tq = 0;
		this.moor = null; // { x, z, yaw }: moored or at anchor
		this.waveF = 0; // the water's slope along the hull (bow higher: +) and across it (port higher: +)
		this.waveS = 0;
		this.windX = 0; // N
		this.windZ = 0;
		this.ground = 0; // m: the deepest the keel was into the sea floor in the last step
		this.groundHit = 0; // m/s: the hardest grounding since it was last read (damage, sounds)
		this.sinking = false;
		// the keel's strips: station z and the lift weight (the skegs aft)
		this.strips = [];
		const sk = type.skeg ?? 0.5;
		for ( let i = 0; i < STRIPS; i ++ ) {

			const zi = ( ( i + 0.5 ) / STRIPS - 0.5 ) * L;
			const aft = Math.max( 0, - zi / ( L / 2 ) );
			this.strips.push( { z: zi, w: 0.3 + sk * 1.5 * aft * aft } );

		}

		this.stripA = L * T / STRIPS;

	}

	get speed() {

		return Math.hypot( this.vx, this.vz );

	}

	// the effective mass for a pull along world direction (nx, nz): surge or sway added mass by the angle
	massAlong( nx, nz ) {

		const s = Math.sin( this.yaw ), c = Math.cos( this.yaw );
		const a = nx * s + nz * c;
		return this.M * ( this.mu * a * a + this.mv * ( 1 - a * a ) );

	}

	// a local point (lx port, lz forward) in the world
	toWorld( lx, lz, out ) {

		const s = Math.sin( this.yaw ), c = Math.cos( this.yaw );
		out.x = this.x + lx * c + lz * s;
		out.z = this.z - lx * s + lz * c;
		return out;

	}

	pointVel( px, pz, out ) {

		const rx = px - this.x, rz = pz - this.z;
		out.x = this.vx + this.r * rz;
		out.z = this.vz - this.r * rx;
		return out;

	}

	addForceAt( fx, fz, px, pz ) {

		this.fx += fx;
		this.fz += fz;
		this.tq += ( pz - this.z ) * fx - ( px - this.x ) * fz;

	}

	clearForces() {

		this.fx = 0; this.fz = 0; this.tq = 0;

	}

	// one step of h seconds. env (optional): groundAt( x, z ) -> the sea floor's height (negative under water);
	// collide( p ) pushes p ({ x, z }) out of the dock's solid parts, true if it moved
	step( h, env = null ) {

		const t = this.type, M = this.M;
		const s = Math.sin( this.yaw ), c = Math.cos( this.yaw );
		const q = 0.5 * RHO;
		// surge and sway (through the water)
		const u = this.vx * s + this.vz * c;
		const v = this.vx * c - this.vz * s;
		const au = Math.abs( u );
		// ---- surge resistance (and a little linear damping, so a drifting hull comes to rest)
		let Fu = - q * this.S * t.ct * u * au - M * 0.012 * u;
		// ---- sideways: cross-flow drag and hull lift on each strip (v + r z at the strip)
		let Fv = - M * 0.02 * v, N = - this.Iz * 0.03 * this.r;
		const cd = t.cd ?? 1, cl = t.cl ?? 3, A = this.stripA;
		for ( const st of this.strips ) {

			const vl = v + this.r * st.z;
			const y = - q * A * ( cd * vl * Math.abs( vl ) + cl * st.w * au * vl );
			Fv += y;
			N += st.z * y;

		}

		// ---- the Munk moment: a hull moving at an angle to its course turns broadside to it
		N -= ( t.munk ?? 0.3 ) * ( this.mv - this.mu ) * M * u * v;
		// ---- waves: pushed down the water's slope (the hull spans the waves: the slope is over its length)
		Fu -= M * GRAV * this.waveF * 0.2;
		Fv -= M * GRAV * this.waveS * 0.2;
		// the rest, in the world frame: to surge / sway
		let fx = this.fx + this.windX, fz = this.fz + this.windZ, tq = this.tq + N;
		// ---- mooring lines (soft springs, well damped)
		if ( this.moor && ! this.sinking ) {

			const k = M * 0.08, cm = 2 * 0.8 * Math.sqrt( k * M );
			fx += ( this.moor.x - this.x ) * k - this.vx * cm;
			fz += ( this.moor.z - this.z ) * k - this.vz * cm;
			let dy = this.moor.yaw - this.yaw;
			dy = Math.atan2( Math.sin( dy ), Math.cos( dy ) );
			const ky = this.Iz * 0.08;
			tq += dy * ky - this.r * 2 * 0.8 * Math.sqrt( ky * this.Iz * this.mr );

		}

		// ---- the sea floor and the dock
		this.ground = 0;
		if ( env && env.groundAt ) {

			const p = _p, vp = _vp;
			for ( const [ ax, az ] of PROBES ) {

				this.toWorld( ax * this.B / 2, az * this.L / 2, p );
				const g = env.groundAt( p.x, p.z );
				const pen = g + this.T;
				if ( ! ( pen > 0 ) ) continue;
				this.ground = Math.max( this.ground, pen );
				this.pointVel( p.x, p.z, vp );
				const sp = Math.hypot( vp.x, vp.z );
				// hitting the bottom: how hard (the closing speed into the slope)
				const gx = env.groundAt( p.x + 1, p.z ) - env.groundAt( p.x - 1, p.z );
				const gz = env.groundAt( p.x, p.z + 1 ) - env.groundAt( p.x, p.z - 1 );
				const gl = Math.hypot( gx, gz );
				const k = Math.min( pen, this.T ) / this.T;
				if ( gl > 1e-4 ) {

					const nx = - gx / gl, nz = - gz / gl; // down the slope (deeper water)
					const into = - ( vp.x * nx + vp.z * nz );
					if ( into > this.groundHit ) this.groundHit = into;
					// the slope lifts her bow: pushed back toward deep water, and stopped from riding further up
					const push = M * GRAV * 0.09 * k / PROBES.length + Math.max( 0, into ) * M * 0.6 / PROBES.length;
					fx += nx * push;
					fz += nz * push;
					tq += ( p.z - this.z ) * nx * push - ( p.x - this.x ) * nz * push;

				}

				// friction on the bottom, capped (a tug can drag a grounded hull off)
				if ( sp > 1e-4 ) {

					const fr = Math.min( sp * M * 2 / PROBES.length, 0.06 * M * GRAV * k / PROBES.length * 3 );
					const ffx = - vp.x / sp * fr, ffz = - vp.z / sp * fr;
					fx += ffx;
					fz += ffz;
					tq += ( p.z - this.z ) * ffx - ( p.x - this.x ) * ffz;

				}

			}

		}

		if ( env && env.collide && env.outline ) {

			const p = _p, vp = _vp;
			for ( const [ lx, lz ] of env.outline ) {

				this.toWorld( lx, lz, p );
				const ox = p.x, oz = p.z;
				if ( ! env.collide( p ) ) continue;
				this.pointVel( ox, oz, vp );
				const k = M * 6 / Math.max( 8, env.outline.length ) * 4, cdm = 2 * 0.7 * Math.sqrt( k * M / env.outline.length );
				const dx = p.x - ox, dz = p.z - oz, dl = Math.hypot( dx, dz ) || 1;
				const nx = dx / dl, nz = dz / dl;
				const vn = vp.x * nx + vp.z * nz;
				const f = Math.max( 0, k * dl - cdm * vn );
				fx += nx * f;
				fz += nz * f;
				tq += ( oz - this.z ) * nx * f - ( ox - this.x ) * nz * f;
				if ( - vn > this.groundHit ) this.groundHit = - vn;

			}

		}

		// ---- integrate: surge and sway each with their own added mass, yaw with its inertia
		Fu += fx * s + fz * c;
		Fv += fx * c - fz * s;
		const au_ = Fu / ( M * this.mu ), av = Fv / ( M * this.mv );
		this.vx += ( au_ * s + av * c ) * h;
		this.vz += ( au_ * c - av * s ) * h;
		this.r += tq / ( this.Iz * this.mr ) * h;
		// (a safety net: nothing a tug can do moves a hull this fast)
		const sp = Math.hypot( this.vx, this.vz );
		if ( sp > 25 ) {

			this.vx *= 25 / sp;
			this.vz *= 25 / sp;

		}

		if ( Math.abs( this.r ) > 1.5 ) this.r = Math.sign( this.r ) * 1.5;
		this.x += this.vx * h;
		this.z += this.vz * h;
		this.yaw += this.r * h;
		if ( this.yaw > Math.PI ) this.yaw -= Math.PI * 2;
		else if ( this.yaw < - Math.PI ) this.yaw += Math.PI * 2;
		this.clearForces();

	}

	isFinite() {

		return Number.isFinite( this.x + this.z + this.yaw + this.vx + this.vz + this.r );

	}

}

const _p = { x: 0, z: 0 };
const _vp = { x: 0, z: 0 };

// The towline. step() gives the tension (N) for the two ends this step; nx, nz: the unit direction from A
// (the tug's hook) to B (the vessel's tow point). The tug is pulled along +n, the vessel along -n.
export class TowlineModel {

	constructor( { mbl = 60000, length = 20, minLength = 6, maxLength = 60, stretchAtBreak = 0.15, zeta = 0.2, heaveRate = 1.2, payRate = 2, winchPull = 0.55 } = {} ) {

		this.mbl = mbl;
		this.minLength = minLength;
		this.maxLength = maxLength;
		this.length = Math.min( maxLength, Math.max( minLength, length ) );
		this.stretchAtBreak = stretchAtBreak;
		this.zeta = zeta;
		this.heaveRate = heaveRate;
		this.payRate = payRate;
		this.winchPull = winchPull;
		this.winch = 0; // +1 heaving in, -1 paying out
		this.tension = 0;
		this.peak = 0;
		this.over = 0; // s spent past the breaking load
		this.snapped = false;
		this.dist = 0;
		this.stretch = 0;
		this.nx = 0;
		this.nz = 1;
		this.moved = 0; // m the winch has moved (for its ratchet)

	}

	get stiffness() {

		return this.mbl / ( this.stretchAtBreak * this.length );

	}

	// ends A (ax, az) and B (bx, bz) with their velocities; mA, mB: the masses on each end (along the line)
	step( h, ax, az, bx, bz, vax, vaz, vbx, vbz, mA, mB ) {

		if ( this.snapped ) return 0;
		// ---- the winch
		const before = this.length;
		if ( this.winch > 0 ) {

			const pull = this.winchPull * this.mbl;
			const k = Math.max( 0, 1 - this.tension / pull );
			this.length -= this.heaveRate * k * h;

		} else if ( this.winch < 0 ) this.length += this.payRate * h;
		this.length = Math.min( this.maxLength, Math.max( this.minLength, this.length ) );
		this.moved += Math.abs( this.length - before );
		// ---- the line
		const dx = bx - ax, dz = bz - az;
		const d = Math.hypot( dx, dz );
		this.dist = d;
		if ( d > 1e-6 ) {

			this.nx = dx / d;
			this.nz = dz / d;

		}

		this.stretch = d - this.length;
		let T = 0;
		if ( this.stretch > 0 ) {

			const k = this.stiffness;
			const mr = mA * mB / ( mA + mB );
			const c = 2 * this.zeta * Math.sqrt( k * mr );
			const rate = ( vbx - vax ) * this.nx + ( vbz - vaz ) * this.nz;
			T = Math.max( 0, k * this.stretch + c * rate );

		}

		// ---- past its breaking load: it parts after a moment (at once when far past)
		if ( T > this.mbl ) this.over += h;
		else this.over = Math.max( 0, this.over - h * 0.5 );
		if ( T > this.mbl * 1.25 || this.over > 0.15 ) {

			this.snapped = true;
			this.snapT = T;

		}

		T = Math.min( T, this.mbl * 1.3 );
		this.tension = T;
		this.peak = Math.max( T, this.peak - this.mbl * 0.12 * h );
		return this.snapped ? 0 : T;

	}

}

// the sag of a slack line (m) hanging between ends d apart with length L, as a parabola: L ~ d + 8 s^2 / 3d
export function lineSag( d, L ) {

	return L > d ? Math.sqrt( 3 * d * ( L - d ) / 8 ) : 0;

}

function inside( poly, x, z ) {

	let sign = 0;
	for ( let i = 0; i < poly.length; i ++ ) {

		const [ ax, az ] = poly[ i ], [ bx, bz ] = poly[ ( i + 1 ) % poly.length ];
		const cr = ( bx - ax ) * ( z - az ) - ( bz - az ) * ( x - ax );
		if ( Math.abs( cr ) < 1e-12 ) continue;
		const sg = cr > 0 ? 1 : - 1;
		if ( sign === 0 ) sign = sg;
		else if ( sg !== sign ) return false;

	}

	return true;

}

// two placed outlines A and B (HullContact.placeOutline): null if apart, else { nx, nz, depth, x, z }: the push
// for A (away from B) and where they touch (the middle of the corners inside the other hull)
export function contact( A, B ) {

	const hit = hullContact( A, B );
	if ( ! hit ) return null;
	let sx = 0, sz = 0, n = 0;
	for ( const [ x, z ] of A ) if ( inside( B, x, z ) ) { sx += x; sz += z; n ++; }
	for ( const [ x, z ] of B ) if ( inside( A, x, z ) ) { sx += x; sz += z; n ++; }
	if ( n === 0 ) {

		// edge on edge: between the two centres
		for ( const [ x, z ] of A ) { sx += x / A.length * 0.5; sz += z / A.length * 0.5; }
		for ( const [ x, z ] of B ) { sx += x / B.length * 0.5; sz += z / B.length * 0.5; }
		n = 1;

	}

	hit.x = sx / n;
	hit.z = sz / n;
	return hit;

}
