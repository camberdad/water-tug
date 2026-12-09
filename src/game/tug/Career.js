import { BOATS, TUG_TIERS, tugOf } from '../BoatCatalog.js';
import { UPGRADES } from '../Gear.js';

// Water Tug, Phase 3: the towing career. Plain data and pure functions (the node tests read them).
//
// Reputation is the career's experience: every job delivered adds some (more for a bigger job, less for a battered
// or late tow), a job failed or given up takes some away (GameState.jobDone / jobFailed). Reputation sets your
// rank, and each rank opens the next tug at the shipyard. A bigger tug is rated for bigger jobs (Jobs.js minTier):
// that is how a rank opens the bigger work. The last two ranks open the best refits (Gear.js `rank` on a level).
//
// The economy pass: a job's reputation is about 0.6 a minute of clean work (Jobs.js), so the ranks are set for the
// money: each rank comes a little before you can afford the tug it opens. A careful skipper with no time wasted is
// a Mate in half an hour, a Skipper at about 3 h, a Tug Master at about 6 h, a Harbour Pilot at about 10 h and a
// Salvage Master at about 16 h, about when the top tug's refit is paid for (most players take longer).

export const RANKS = [
	{ rep: 0, title: 'Deckhand' },
	{ rep: 20, title: 'Mate' },
	{ rep: 110, title: 'Skipper' },
	{ rep: 250, title: 'Tug Master' },
	{ rep: 425, title: 'Harbour Pilot' },
	{ rep: 700, title: 'Salvage Master' },
];

// a save from before the economy pass: its reputation on the old ranks (0, 10, 30, 60, 100, 160), carried onto these
// so that the rank stays the same, and as far into it
const OLD_RANKS = [ 0, 10, 30, 60, 100, 160 ];
export function carryRep( old ) {

	const o = Math.max( 0, old || 0 ), n = RANKS.map( ( r ) => r.rep ), last = OLD_RANKS.length - 1;
	if ( o >= OLD_RANKS[ last ] ) return Math.round( n[ last ] + ( o - OLD_RANKS[ last ] ) * ( n[ last ] - n[ last - 1 ] ) / ( OLD_RANKS[ last ] - OLD_RANKS[ last - 1 ] ) );
	let i = 0;
	while ( o >= OLD_RANKS[ i + 1 ] ) i ++;
	return Math.round( n[ i ] + ( o - OLD_RANKS[ i ] ) / ( OLD_RANKS[ i + 1 ] - OLD_RANKS[ i ] ) * ( n[ i + 1 ] - n[ i ] ) );

}

// your rank for a reputation: { index, title, rep (where it starts), next (the next rank, or null), progress 0..1 to it }
export function rankOf( rep = 0 ) {

	let i = 0;
	while ( i + 1 < RANKS.length && rep >= RANKS[ i + 1 ].rep ) i ++;
	const r = RANKS[ i ], next = RANKS[ i + 1 ] || null;
	return { index: i, title: r.title, rep: r.rep, next, progress: next ? Math.min( 1, Math.max( 0, ( rep - r.rep ) / ( next.rep - r.rep ) ) ) : 1 };

}

// can this tug be bought? { ok } or { ok: false, why } (owned, the rank, the money)
export function tugLock( state, id ) {

	const b = BOATS[ id ];
	if ( ! b || ! TUG_TIERS.includes( id ) ) return { ok: false, why: 'Not for sale' };
	if ( state.boats.includes( id ) ) return { ok: false, why: 'Yours' };
	const need = RANKS[ tugOf( id ).rank ];
	if ( rankOf( state.career.rep ).index < tugOf( id ).rank ) return { ok: false, why: `Needs the rank of ${ need.title } (reputation ${ need.rep })`, rank: true };
	if ( b.price > state.money ) return { ok: false, why: `$${ ( b.price - state.money ).toLocaleString() } to go`, money: true };
	return { ok: true };

}

// the tugs a rank opens (for the promotion toast)
export function tugsOpenedAt( rankIndex ) {

	return TUG_TIERS.filter( ( id ) => tugOf( id ).rank === rankIndex && rankIndex > 0 ).map( ( id ) => BOATS[ id ].name );

}

// the refit levels a rank opens: [ { key, track, label } ] (for the promotion toast and the Career tab)
export function refitsOpenedAt( rankIndex ) {

	const out = [];
	for ( const [ key, u ] of Object.entries( UPGRADES ) ) u.levels.forEach( ( lv ) => {

		if ( lv.rank === rankIndex && rankIndex > 0 ) out.push( { key, track: u.name, label: lv.label } );

	} );
	return out;

}

// can the next level of a refit track be fitted? { ok } or { ok: false, why, rank | money }: the best levels need the
// last two ranks
export function refitLock( state, key, next ) {

	if ( ! next ) return { ok: false, why: 'Fully fitted' };
	if ( next.rank && rankOf( state.career.rep ).index < next.rank ) return { ok: false, why: `Needs the rank of ${ RANKS[ next.rank ].title } (reputation ${ RANKS[ next.rank ].rep })`, rank: true };
	if ( next.cost > state.money ) return { ok: false, why: `$${ ( next.cost - state.money ).toLocaleString() } to go`, money: true };
	return { ok: true };

}
