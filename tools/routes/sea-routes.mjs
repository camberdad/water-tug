// Water Tug: the sea routes between the dock zones, measured on the island's terrain.
//
// The straight line between two berths can run across the island (the barge berth to Eastwind crosses a headland
// 30 m high), so a haul's pay and clock (Jobs.js jobTime) go by the shortest way by water instead: a shortest path
// over a 12 m grid of water at least 4 m deep (a loaded barge and a margin under her). Run it after moving a zone
// or changing the terrain, and paste its output over SEA_ROUTES and SEA_LANES (the turning points of the way round,
// for the job's waypoint) in src/game/tug/Jobs.js:
//
//   node tools/routes/sea-routes.mjs
import { TerrainData } from '../../src/world/TerrainData.js';
import { DOCK_ZONES } from '../../src/game/tug/Jobs.js';

const T = new TerrainData();
const S = 12, X0 = - 2800, Z0 = - 1400, NX = Math.ceil( 5600 / S ), NZ = Math.ceil( 4500 / S ), MIN_DEPTH = 4;
const depth = new Float32Array( NX * NZ );
for ( let j = 0; j < NZ; j ++ ) for ( let i = 0; i < NX; i ++ ) depth[ j * NX + i ] = - T.heightAt( X0 + i * S, Z0 + j * S );
const ok = ( i, j ) => i >= 0 && j >= 0 && i < NX && j < NZ && depth[ j * NX + i ] > MIN_DEPTH;
const cellOf = ( p ) => [ Math.round( ( p.x - X0 ) / S ), Math.round( ( p.z - Z0 ) / S ) ];
function nearestOk( [ i0, j0 ] ) {

	for ( let r = 0; r < 40; r ++ ) for ( let i = i0 - r; i <= i0 + r; i ++ ) for ( let j = j0 - r; j <= j0 + r; j ++ ) if ( ok( i, j ) ) return [ i, j ];
	throw new Error( 'no water near ' + i0 + ',' + j0 );

}

// Dijkstra from one cell over the whole grid (8 neighbours, binary heap): { D (m), P (the cell each came from) }
function fromCell( [ si, sj ] ) {

	const D = new Float64Array( NX * NZ ).fill( Infinity ), P = new Int32Array( NX * NZ ).fill( - 1 ), heap = [];
	const push = ( d, k ) => {

		heap.push( [ d, k ] );
		let c = heap.length - 1;
		while ( c > 0 ) {

			const p = ( c - 1 ) >> 1;
			if ( heap[ p ][ 0 ] <= heap[ c ][ 0 ] ) break;
			[ heap[ p ], heap[ c ] ] = [ heap[ c ], heap[ p ] ];
			c = p;

		}

	};

	const pop = () => {

		const top = heap[ 0 ], last = heap.pop();
		if ( heap.length ) {

			heap[ 0 ] = last;
			let c = 0;
			for ( ;; ) {

				const l = 2 * c + 1, r = l + 1;
				let m = c;
				if ( l < heap.length && heap[ l ][ 0 ] < heap[ m ][ 0 ] ) m = l;
				if ( r < heap.length && heap[ r ][ 0 ] < heap[ m ][ 0 ] ) m = r;
				if ( m === c ) break;
				[ heap[ m ], heap[ c ] ] = [ heap[ c ], heap[ m ] ];
				c = m;

			}

		}

		return top;

	};

	const N = [ [ 1, 0, 1 ], [ - 1, 0, 1 ], [ 0, 1, 1 ], [ 0, - 1, 1 ], [ 1, 1, Math.SQRT2 ], [ 1, - 1, Math.SQRT2 ], [ - 1, 1, Math.SQRT2 ], [ - 1, - 1, Math.SQRT2 ] ];
	const s = sj * NX + si;
	D[ s ] = 0;
	push( 0, s );
	while ( heap.length ) {

		const [ d, k ] = pop();
		if ( d > D[ k ] ) continue;
		const i = k % NX, j = ( k - i ) / NX;
		for ( const [ di, dj, w ] of N ) {

			const ni = i + di, nj = j + dj;
			if ( ! ok( ni, nj ) ) continue;
			const nk = nj * NX + ni, nd = d + w * S;
			if ( nd < D[ nk ] ) {

				D[ nk ] = nd;
				P[ nk ] = k;
				push( nd, nk );

			}

		}

	}

	return { D, P };

}

// clear water all along a straight leg (sampled every 6 m, a little shallower allowed than the grid's)
const clear = ( a, b ) => {

	const n = Math.ceil( Math.hypot( b.x - a.x, b.z - a.z ) / 6 );
	for ( let k = 0; k <= n; k ++ ) if ( - T.heightAt( a.x + ( b.x - a.x ) * k / n, a.z + ( b.z - a.z ) * k / n ) < MIN_DEPTH - 1 ) return false;
	return true;

};

// the turning points of a path (world points, A to B): from each, the furthest point still in clear sight
function corners( pts ) {

	const out = [];
	let i = 0;
	while ( i < pts.length - 1 ) {

		let j = pts.length - 1;
		while ( j > i + 1 && ! clear( pts[ i ], pts[ j ] ) ) j --;
		if ( j < pts.length - 1 ) out.push( pts[ j ] );
		i = j;

	}

	return out;

}

const ids = Object.keys( DOCK_ZONES );
const cells = Object.fromEntries( ids.map( ( id ) => [ id, nearestOk( cellOf( DOCK_ZONES[ id ] ) ) ] ) );
const lines = [], lanes = [];
for ( let a = 0; a < ids.length; a ++ ) {

	const { D, P } = fromCell( cells[ ids[ a ] ] );
	if ( process.env.ROUTES_PROGRESS ) console.error( `from ${ ids[ a ] }` );
	for ( let b = a + 1; b < ids.length; b ++ ) {

		const [ i, j ] = cells[ ids[ b ] ];
		// an 8-way grid path runs up to ~8% long: x0.96 brings it near the true shortest way
		const sea = Math.round( D[ j * NX + i ] * 0.96 / 5 ) * 5;
		const A = DOCK_ZONES[ ids[ a ] ], B = DOCK_ZONES[ ids[ b ] ], line = Math.hypot( A.x - B.x, A.z - B.z );
		lines.push( [ `'${ ids[ a ] }>${ ids[ b ] }'`, Math.max( Math.round( line / 5 ) * 5, sea ), Math.round( line ) ] );
		// where the straight line won't do, the turning points of the way round (from a to b)
		if ( clear( A, B ) ) continue;
		const pts = [];
		for ( let k = j * NX + i; k >= 0; k = P[ k ] ) pts.push( { x: X0 + ( k % NX ) * S, z: Z0 + Math.floor( k / NX ) * S } );
		pts.reverse(); // P runs back from b to a
		pts[ 0 ] = { x: A.x, z: A.z };
		pts[ pts.length - 1 ] = { x: B.x, z: B.z };
		lanes.push( [ `'${ ids[ a ] }>${ ids[ b ] }'`, corners( pts ).map( ( q ) => `[ ${ Math.round( q.x ) }, ${ Math.round( q.z ) } ]` ).join( ', ' ) ] );

	}

}

console.log( 'export const SEA_ROUTES = {' );
for ( const [ k, sea, line ] of lines ) console.log( `\t${ k }: ${ sea },${ sea > line * 1.15 ? ` // straight: ${ line }` : '' }` );
console.log( '};' );
console.log( '// the turning points of the way by water where the straight line runs aground (from the first zone to the second)' );
console.log( 'export const SEA_LANES = {' );
for ( const [ k, pts ] of lanes ) console.log( `	${ k }: [ ${ pts } ],` );
console.log( '};' );
