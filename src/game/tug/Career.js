import { BOATS, TUG_TIERS, tugOf } from '../BoatCatalog.js';

// Water Tug, Phase 3: the towing career. Plain data and pure functions (the node tests read them).
//
// Reputation is the career's experience: every job delivered adds some (more for a bigger job, less for a battered
// or late tow), a job failed or given up takes some away (GameState.jobDone / jobFailed). Reputation sets your
// rank, and each rank opens the next tug at the shipyard. A bigger tug is rated for bigger jobs (Jobs.js minTier):
// that is how a rank opens the bigger work.

export const RANKS = [
	{ rep: 0, title: 'Deckhand' },
	{ rep: 10, title: 'Mate' },
	{ rep: 30, title: 'Skipper' },
	{ rep: 60, title: 'Tug Master' },
	{ rep: 100, title: 'Harbour Pilot' },
	{ rep: 160, title: 'Salvage Master' },
];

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
