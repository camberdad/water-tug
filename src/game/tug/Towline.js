import { BufferGeometry, Float32BufferAttribute, BufferAttribute, Mesh, Vector3 } from '../../engine/index.js';
import { standard } from '../../materials/Materials.js';
import { lineSag } from './TowPhysics.js';

// Water Tug: the towline as drawn. A braided nylon hawser, a real tube (a little thicker far away, so it never
// vanishes against the sea), laid every frame from the tug's tow post to the tow's bitts on the hulls as drawn
// (Game.lateUpdate, after the boat has moved):
//   taut    almost straight: the line's own weight against its tension (s = w d^2 / 8T)
//   slack   hanging in a curve as long as the line paid out (s ~ sqrt(3 d (L - d) / 8)); where it would dip
//           below the water it lies awash on the surface
//   parted  (snap) both ends recoil toward their boats, whipping, and fall into the sea

const N = 32; // segments along
const R = 6; // around
const W_LINE = 6; // N per m: the hawser's weight
const _t = new Vector3();
const _n = new Vector3();
const _m = new Vector3();
const _q = new Vector3();
const UP = new Vector3( 0, 1, 0 );

function tubeGeometry() {

	const nv = ( N + 1 ) * R;
	const g = new BufferGeometry();
	g.setAttribute( 'position', new Float32BufferAttribute( new Float32Array( nv * 3 ), 3 ) );
	g.setAttribute( 'normal', new Float32BufferAttribute( new Float32Array( nv * 3 ), 3 ) );
	const uv = new Float32Array( nv * 2 );
	for ( let i = 0; i <= N; i ++ ) for ( let j = 0; j < R; j ++ ) {

		uv[ ( i * R + j ) * 2 ] = i / N;
		uv[ ( i * R + j ) * 2 + 1 ] = j / R;

	}

	g.setAttribute( 'uv', new Float32BufferAttribute( uv, 2 ) );
	const idx = [];
	for ( let i = 0; i < N; i ++ ) for ( let j = 0; j < R; j ++ ) {

		const a = i * R + j, b = i * R + ( j + 1 ) % R, c = ( i + 1 ) * R + j, d = ( i + 1 ) * R + ( j + 1 ) % R;
		idx.push( a, c, b, b, c, d );

	}

	g.setIndex( new BufferAttribute( new Uint32Array( idx ), 1 ) );
	return g;

}

export class Towline {

	constructor( scene, camera ) {

		this.camera = camera;
		this.mat = standard( { color: 0xe6dcc2, roughness: 0.85 } );
		this.mat.name = 'hawser';
		this.meshes = [ 0, 1 ].map( ( i ) => {

			const m = new Mesh( tubeGeometry(), this.mat );
			m.name = 'towline-' + i;
			m.frustumCulled = false;
			m.castShadow = true;
			m.receiveShadow = true;
			m.visible = false;
			scene.add( m );
			return m;

		} );
		this.pts = [ [], [] ].map( ( a ) => {

			for ( let i = 0; i <= N; i ++ ) a.push( new Vector3() );
			return a;

		} );
		this.sag = 0;
		this.snap = null; // { t, at, len, side } while the parted ends whip
		this.time = 0;

	}

	hide() {

		for ( const m of this.meshes ) m.visible = false;

	}

	// a line made fast: a (the tow post) to b (the bitts), line: TowlineModel; waterA / waterB the sea level at
	// each end (the hulls' heave)
	draw( a, b, line, waterA, waterB, dt ) {

		this.snap = null;
		const d = a.distanceTo( b );
		const T = line.tension;
		let s;
		if ( T > 1 ) s = Math.min( 1.5, W_LINE * d * d / ( 8 * T ) );
		else s = Math.max( 0.25, lineSag( d, Math.max( line.length, d ) ) );
		this.sag += ( s - this.sag ) * ( dt > 0 ? Math.min( 1, dt * 8 ) : 1 );
		const P = this.pts[ 0 ];
		for ( let i = 0; i <= N; i ++ ) {

			const u = i / N;
			const p = P[ i ].lerpVectors( a, b, u );
			p.y -= 4 * this.sag * u * ( 1 - u );
			// a slack bight floats on the surface (a wet hawser lies awash: still to be seen, so the slack shows)
			const w = waterA + ( waterB - waterA ) * u + 0.03;
			if ( p.y < w ) p.y = w;

		}

		this.lay( this.meshes[ 0 ], P );
		this.meshes[ 1 ].visible = false;

	}

	// the line parts: remember where (a, b: the ends now; the break somewhere along it)
	part( a, b, length ) {

		const k = 0.3 + Math.random() * 0.4;
		this.snap = { t: 0, at: new Vector3().lerpVectors( a, b, k ), k, len: length };

	}

	// the parted ends: each recoils from the break toward its boat, whipping, and drops into the sea
	drawParted( a, b, waterA, waterB, dt ) {

		const S = this.snap;
		if ( ! S ) return this.hide();
		S.t += dt;
		const t = S.t;
		if ( t > 2.4 ) {

			this.snap = null;
			return this.hide();

		}

		for ( let side = 0; side < 2; side ++ ) {

			const anchor = side ? b : a;
			const water = side ? waterB : waterA;
			const P = this.pts[ side ];
			// the loose end: snapping back fast (an elastic recoil), then hanging off the boat into the water
			const half = S.len * ( side ? 1 - S.k : S.k );
			const back = Math.exp( - t * 5 );
			const end = _q.lerpVectors( anchor, S.at, back );
			const hang = Math.min( half, 2 + t * 3 );
			end.y = Math.max( water - 0.3, end.y - ( 1 - back ) * hang - t * t * 2 );
			// sideways across the line: a whip that dies away
			_t.subVectors( end, anchor );
			_n.crossVectors( _t, UP );
			if ( _n.lengthSq() < 1e-6 ) _n.set( 1, 0, 0 );
			_n.normalize();
			const amp = 1.4 * Math.exp( - t * 2.5 ) * Math.min( 1, half / 8 );
			for ( let i = 0; i <= N; i ++ ) {

				const u = i / N;
				const p = P[ i ].lerpVectors( anchor, end, u );
				p.y -= 4 * Math.min( 2.5, t * 4 ) * u * ( 1 - u );
				p.addScaledVector( _n, Math.sin( u * 9 - t * 30 + side * 2 ) * amp * u );
				if ( p.y < water - 0.25 ) p.y = water - 0.25;

			}

			this.lay( this.meshes[ side ], P );

		}

	}

	// the tube along points P (world)
	lay( mesh, P ) {

		const g = mesh.geometry;
		const pos = g.attributes.position.array, nrm = g.attributes.normal.array;
		const cam = this.camera.position;
		for ( let i = 0; i <= N; i ++ ) {

			const p = P[ i ];
			_t.subVectors( P[ Math.min( N, i + 1 ) ], P[ Math.max( 0, i - 1 ) ] );
			if ( _t.lengthSq() < 1e-10 ) _t.set( 0, 0, 1 );
			_t.normalize();
			_n.crossVectors( _t, UP );
			if ( _n.lengthSq() < 1e-6 ) _n.set( 1, 0, 0 );
			_n.normalize();
			_m.crossVectors( _n, _t ).normalize();
			// 4 cm thick close to, never under about a pixel and a half far away
			const r = Math.max( 0.04, p.distanceTo( cam ) * 0.0011 );
			for ( let j = 0; j < R; j ++ ) {

				const ang = j / R * Math.PI * 2;
				const cx = Math.cos( ang ), sx = Math.sin( ang );
				const nx = _n.x * cx + _m.x * sx, ny = _n.y * cx + _m.y * sx, nz = _n.z * cx + _m.z * sx;
				const k = ( i * R + j ) * 3;
				pos[ k ] = p.x + nx * r; pos[ k + 1 ] = p.y + ny * r; pos[ k + 2 ] = p.z + nz * r;
				nrm[ k ] = nx; nrm[ k + 1 ] = ny; nrm[ k + 2 ] = nz;

			}

		}

		g.attributes.position.needsUpdate = true;
		g.attributes.normal.needsUpdate = true;
		mesh.visible = true;

	}

}
