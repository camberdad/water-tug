import { Mesh, Vector3 } from '../../engine/index.js';
import { prepare, mergePrepared, box, cylinder, sphere, mat4 } from '../../world/boat/GeoKit.js';
import { createPropMaterial } from '../GameMaterials.js';
import * as U from '../Units.js';
import { DOCK_ZONES, HOLD_S, CATCH_SPEED, KIND_NAMES, OUT_THERE, dolphinsOf, zoneCheck, jobPay, jobRep, makeOffers, rng, toZone, failCost, groundAt, lanesInto } from './Jobs.js';
import { VESSEL_TYPES } from './VesselTypes.js';
import { tierName } from '../BoatCatalog.js';
import { rankOf, tugsOpenedAt, refitsOpenedAt } from './Career.js';

// Water Tug, Phase 2: the job board and the job in hand. game.jobs is this object.
//
//   the board         four offers at harbour services (U at the pier, the dock kiosk or a sea station: the
//                     Jobs tab), one of each kind, refreshed every few minutes, after each job and when you
//                     change tugs. A job above your tug's rating shows locked (Phase 3)
//   the job           accept one: her vessel is put where the job says (moored at a berth, adrift, leaking or
//                     aground out on the water). Pick her up (make a line fast: the clock starts, for a rescue it
//                     runs from the start), bring her into the destination zone, stop her there lined up (a
//                     berth), and hold her still a few seconds: delivered. The pay drops with every knock she
//                     takes and with every minute late; if she sinks, the job fails
//   on the water      the destination's buoys (and the deepwater berth's dolphins, always there), a waypoint over
//                     the target, minimap markers for her and the zone, and the job card (what to do next, the pay
//                     as it stands, the time left)
//
// The pure rules (zones, the delivery check, the pay) are in Jobs.js.

const OFFER_REFRESH_S = 300;
const RETIRE_S = 240; // a finished job's vessel is cleared away after this long (or once you are well away)
const _v = new Vector3();
const _f = new Vector3();
const _r = new Vector3();
const _u = new Vector3();

const CSS = /* css */`
.ww-job { position: absolute; left: var(--tw-edge); top: calc(var(--tw-edge) + 96 * var(--tw-u)); width: calc(270 * var(--tw-u));
	padding: var(--tw-3) var(--tw-4); border-radius: var(--tw-r-lg); font: 500 var(--tw-fs-sm) var(--tw-font); color: var(--tw-ink-2);
	pointer-events: none; display: grid; gap: calc(5 * var(--tw-u)); opacity: 0; transform: translateX(-8px); transition: opacity var(--tw-med), transform var(--tw-med); }
.ww-job.is-on { opacity: 1; transform: none; }
.ww-job .ww-job-kind { font: 600 var(--tw-fs-xs) var(--tw-mono); letter-spacing: 0.12em; text-transform: uppercase; color: #6fd6c6; }
.ww-job.is-done .ww-job-kind { color: #76e5a0; }
.ww-job.is-failed .ww-job-kind { color: #ff7a6a; }
.ww-job h3 { margin: 0; font: 600 var(--tw-fs-md, 15px) var(--tw-font); color: var(--tw-ink); }
.ww-job .ww-job-do { color: var(--tw-ink); }
.ww-job .ww-job-hint { color: #ffd27a; }
.ww-job .ww-job-meta { display: flex; justify-content: space-between; gap: var(--tw-2); font: 600 var(--tw-fs-sm) var(--tw-mono); color: var(--tw-ink); }
.ww-job .ww-job-meta .is-late { color: #ff7a6a; }
.ww-job .ww-job-hold { height: calc(5 * var(--tw-u)); border-radius: 99px; background: var(--tw-fill-2); overflow: hidden; display: none; }
.ww-job.is-holding .ww-job-hold { display: block; }
.ww-job .ww-job-hold > span { display: block; height: 100%; width: 0; background: #76e5a0; border-radius: inherit; }
.ww-wp { position: absolute; left: 0; top: 0; pointer-events: none; display: none; font: 600 var(--tw-fs-xs) var(--tw-mono); color: #fff;
	text-shadow: 0 1px 3px rgba(0,0,0,0.8); white-space: nowrap; }
.ww-wp.is-on { display: block; }
.ww-wp > i { position: absolute; left: -9px; top: -22px; width: 18px; height: 18px; border-radius: 50% 50% 50% 0; transform: rotate(-45deg);
	background: #ffcf3a; box-shadow: 0 0 0 2px rgba(11,20,24,0.85), 0 0 12px rgba(255,207,58,0.7); }
.ww-wp.is-zone > i { background: #76e5a0; box-shadow: 0 0 0 2px rgba(11,20,24,0.85), 0 0 12px rgba(118,229,160,0.7); }
.ww-wp > span { position: absolute; left: 0; top: 4px; transform: translateX(-50%); padding: 1px 6px; border-radius: 6px; background: rgba(11,20,24,0.6); }
.ww-wp > b { position: absolute; left: -7px; top: -7px; width: 14px; height: 14px; display: none; }
.ww-wp.is-edge > i { display: none; }
.ww-wp.is-edge > b { display: block; border: solid #ffcf3a; border-width: 0 3px 3px 0; }
.ww-wp.is-edge.is-zone > b { border-color: #76e5a0; }
.gm-mk.is-job-pick > i { background: #ffcf3a; width: calc(16 * var(--tw-u)); height: calc(16 * var(--tw-u)); margin: calc(-8 * var(--tw-u)) 0 0 calc(-8 * var(--tw-u));
	box-shadow: 0 0 0 2px #0b1418, 0 0 10px rgba(255,207,58,0.9); animation: ww-blink 1.2s infinite; }
.gm-mk.is-job-drop > i { background: #76e5a0; width: calc(16 * var(--tw-u)); height: calc(16 * var(--tw-u)); margin: calc(-8 * var(--tw-u)) 0 0 calc(-8 * var(--tw-u));
	border-radius: 3px; box-shadow: 0 0 0 2px #0b1418, 0 0 10px rgba(118,229,160,0.9); }
.gm-mk.is-job-pick > b, .gm-mk.is-job-drop > b { border-color: currentColor; }
.gm-mk.is-job-pick { color: #ffcf3a; } .gm-mk.is-job-drop { color: #76e5a0; }
`;

// out on the water, far from any berth: the clock runs from the start, and the marker finds her

const h = ( tag, cls, html ) => {

	const e = document.createElement( tag );
	if ( cls ) e.className = cls;
	if ( html !== undefined ) e.innerHTML = html;
	return e;

};

// a distance for the HUD: feet close in, miles further off
export const farText = ( m ) => m < 450 ? U.ft( m ) : `${ ( m / 1609.34 ).toFixed( m < 1609 ? 2 : 1 ) } mi`;
const clock = ( s ) => {

	const a = Math.max( 0, Math.round( Math.abs( s ) ) );
	return `${ s < 0 ? '+' : '' }${ Math.floor( a / 60 ) }:${ String( a % 60 ).padStart( 2, '0' ) }`;

};

export class JobBoard {

	constructor( game ) {

		this.game = game;
		this.app = game.app;
		this.offers = [];
		this.offersT = 0; // s until the board is refreshed
		this.active = null; // the job in hand
		this.finished = null; // { job, ok, t } the last result, shown on the card for a while
		this.retiring = []; // { v, t } finished jobs' vessels waiting to be cleared away
		this.time = 0;
		this._seed = ( Date.now() ^ 0x5eed ) >>> 0;
		this.zoneMarks = new Map(); // zone id -> its buoys (Mesh), built when first needed
		this.buildDolphins();
		this.refreshOffers();

	}

	// ---------------------------------------------------------------- the board

	refreshOffers() {

		this._tier = this.game.state.stats.tier;
		const c = this.game.state.career;
		this.offers = makeOffers( rng( this._seed ++ ), { tier: this._tier, first: ! c.jobs && ! c.failed } );
		// a boat aground is put on a real shoal now, so the board says what you will find (no shoal near her: she
		// is adrift, and paid as that)
		for ( const job of this.offers ) if ( job.start.aground ) groundAt( job, this.shoalNear( job.start.x, job.start.z, VESSEL_TYPES[ job.type ] ) );
		this.offersT = OFFER_REFRESH_S;

	}

	canTake( job ) {

		if ( this.active ) return { ok: false, why: 'Finish the job in hand first' };
		if ( ( job.minTier || 1 ) > this.game.state.stats.tier ) {
			const name = tierName( job.minTier );
			return { ok: false, why: `Needs ${ /^[AEIOU]/i.test( name ) ? 'an' : 'a' } ${ name } tug or bigger`, tier: true };
		}
		return { ok: true };

	}

	accept( id ) {

		const job = this.offers.find( ( j ) => j.id === id );
		if ( ! job || ! this.canTake( job ).ok ) return false;
		const towing = this.game.towing;
		const st = job.start;
		const v = towing.spawn( job.type, { x: st.x, z: st.z, yaw: st.yaw, state: st.state } );
		v.job = job;
		if ( st.aground ) this.strand( v, st.shoal ? { x: st.x, z: st.z, yaw: st.yaw } : null );
		if ( st.leakS ) v.leak = 1 / st.leakS;
		job.vessel = v;
		job.phase = 'pickup';
		job.acceptedAt = this.time;
		job.clockAt = OUT_THERE.has( job.kind ) ? this.time : null;
		job.knock0 = v.knocked;
		job.holdT = 0;
		this.active = job;
		this.finished = null;
		this.offers = this.offers.filter( ( j ) => j !== job );
		this.marks( job );
		this.game.toast( `${ job.title }: ${ v.name } · ${ OUT_THERE.has( job.kind ) ? `follow the yellow marker to her, ${ farText( this.distTo( v.pos ) ) } out` : `she is at ${ job.fromName }` }`, 4200 );
		return true;

	}

	// give the job up: she is taken off your hands, for a cancellation fee, and your reputation suffers
	abandon() {

		const job = this.active;
		if ( ! job ) return;
		this.fail( 'You gave the job up', failCost( job, false ) );

	}

	// ---------------------------------------------------------------- the job's vessel

	// the nearest shoal to (x, z) for a hull of type def: the shallowest water she still floats on a little of,
	// along the shortest of 16 bearings, heading in more or less bow first ({ x, z, yaw }; null: none within reach)
	shoalNear( x0, z0, def ) {

		const T = this.app.terrainData;
		if ( ! T ) return null;
		let best = null;
		for ( let k = 0; k < 16; k ++ ) {

			const a = k / 16 * Math.PI * 2, dx = Math.cos( a ), dz = Math.sin( a );
			for ( let r = 0; r < 420; r += 3 ) {

				const x = x0 + dx * r, z = z0 + dz * r, d = - T.heightAt( x, z );
				if ( d > def.draft * 0.85 ) continue;
				if ( d > def.draft * 0.45 && ( ! best || r < best.r ) ) best = { x, z, r, yaw: Math.atan2( dx, dz ) + ( Math.random() - 0.5 ) * 1.2 };
				break;

			}

		}

		return best && { x: best.x, z: best.z, yaw: best.yaw };

	}

	// put a rescue that should be aground on her shoal (the one the board found for her, else the nearest)
	strand( v, spot = null ) {

		const b = v.body;
		const best = spot || this.shoalNear( b.x, b.z, v.def );
		if ( ! best ) return;
		b.x = best.x;
		b.z = best.z;
		b.yaw = best.yaw;
		b.moor = null;
		v.pos.set( b.x, 0, b.z );
		v.home.x = b.x;
		v.home.z = b.z;
		v.pose( 0 );

	}

	onHitch( v ) {

		const job = this.active;
		if ( ! job || job.vessel !== v || job.phase !== 'pickup' ) return;
		job.phase = 'tow';
		if ( job.clockAt === null ) job.clockAt = this.time;
		this.marks( job );
		const zone = DOCK_ZONES[ job.zone ];
		this.game.toast( `On the clock · bring ${ v.name } to ${ zone.name }${ zone.align ? ', stopped and lined up with the berth' : '' }`, 3800 );

	}

	onFounder( v ) {

		const job = this.active;
		if ( job && job.vessel === v ) this.fail( `${ v.name } sank`, failCost( job, true ) );

	}

	// ---------------------------------------------------------------- results

	elapsed( job ) {

		return job.clockAt === null ? 0 : this.time - job.clockAt;

	}

	// the pay as it stands now (knocks so far; late by the clock)
	payNow( job ) {

		return jobPay( job, { knocks: job.vessel.knocked - job.knock0, lateS: Math.max( 0, this.elapsed( job ) - job.timeS ) } );

	}

	complete() {

		const job = this.active, v = job.vessel, game = this.game;
		const knocks = v.knocked - job.knock0, lateS = Math.max( 0, this.elapsed( job ) - job.timeS );
		const pay = jobPay( job, { knocks, lateS } ), rep = jobRep( job, { knocks, lateS } );
		const was = rankOf( game.state.career.rep ).index;
		game.state.jobDone( job.kind, pay, rep );
		const now = rankOf( game.state.career.rep );
		for ( const L of game.towing.linesOn( v ) ) game.towing.castOff( false, L );
		v.body.moor = { x: v.body.x, z: v.body.z, yaw: v.body.yaw };
		v.state = 'moored';
		v.leak = 0;
		if ( this.app.audio && this.app.audio.coin ) this.app.audio.coin();
		const cut = [];
		if ( knocks > 0.005 ) cut.push( `knocks −${ Math.round( Math.min( 1, knocks * 2.5 ) * 100 ) }%` );
		if ( lateS > 0 ) cut.push( `${ Math.ceil( lateS / 60 ) } min late` );
		game.toast( `Delivered! ${ v.name } is ${ job.kind === 'pilot' && job.zone === 'deep' ? 'alongside' : 'safe at' } ${ DOCK_ZONES[ job.zone ].name } · $${ pay.toLocaleString() }${ cut.length ? ` (${ cut.join( ', ' ) })` : '' } · +${ rep } reputation`, 5200 );
		// a promotion: the new rank, and the tug it opens at the shipyard
		if ( now.index > was ) {

			const opened = tugsOpenedAt( now.index ), refits = refitsOpenedAt( now.index );
			const news = opened.length ? ` The ${ opened.join( ' and the ' ) } is for sale at the Shipyard (U).` : refits.length ? ` ${ refits.length } new refits are open on the Refit tab (U): ${ refits.slice( 0, 2 ).map( ( f ) => f.label.toLowerCase() ).join( ', ' ) } and more.` : '';
			game.toast( `Promoted to ${ now.title }!${ news }`, 6500 );

		}

		this.finished = { job, ok: true, pay, rep, t: 7, rank: now.index > was ? now.title : null };
		this.end( job );

	}

	// cost: { fee, rep } (Jobs.failCost)
	fail( why, cost ) {

		const job = this.active, game = this.game;
		const paid = game.state.jobFailed( cost.rep, cost.fee );
		game.toast( `Job failed: ${ why } · ${ paid > 0 ? `$${ paid.toLocaleString() } to the owner · ` : '' }−${ cost.rep } reputation`, 4600 );
		this.finished = { job, ok: false, why, rep: - cost.rep, fee: paid, t: 7 };
		this.end( job );

	}

	end( job ) {

		this.active = null;
		const v = job.vessel;
		v.done = true; // no new lines on her (Towing.updateReach); she is cleared away soon
		this.retiring.push( { v, t: 0 } );
		this.marks( null );
		this.refreshOffers();

	}

	// in the zone, lined up and slow: the dock hands take her lines (the anchorage: she lets go her anchor) and the
	// moorings stop her where she lies. Dragged out of the zone, she is let go again
	catchLines( job, zone, c ) {

		const v = job.vessel, b = v.body;
		// (a line made fast again casts her moorings off: Towing.hitch)
		if ( ! b.moor && c.catchable && ! b.sinking && ! ( b.ground > 0.15 ) ) {

			if ( ! job.caught ) this.game.toast( zone.kind === 'anchorage' ? `${ v.name } lets go her anchor · hold her steady` : `The dock hands have ${ v.name }'s lines · hold her steady`, 2600 );
			job.caught = true;
			b.moor = { x: b.x, z: b.z, yaw: b.yaw };

		} else if ( job.caught && b.moor && ! c.inside ) {

			job.caught = false;
			if ( ! b.sinking ) b.moor = null;

		}

	}

	distTo( p ) {

		const b = this.app.boatCtl.position;
		return Math.hypot( p.x - b.x, p.z - b.z );

	}

	// ---------------------------------------------------------------- per frame

	update( dt ) {

		this.time += dt;
		const towing = this.game.towing;
		if ( ! this.active ) {

			this.offersT -= dt;
			// (a new tug: a new board, leaning toward her work)
			if ( this.offersT <= 0 || this.game.state.stats.tier !== this._tier ) this.refreshOffers();

		}

		// finished jobs' vessels: cleared away once you are well off, or after a while
		for ( const r of this.retiring.slice() ) {

			r.t += dt;
			const v = r.v;
			const gone = ! v.active || ( r.t > 20 && this.distTo( v.pos ) > 260 ) || r.t > RETIRE_S;
			if ( gone && ! towing.linesOn( v ).length ) {

				towing.remove( v );
				this.retiring.splice( this.retiring.indexOf( r ), 1 );

			}

		}

		const job = this.active;
		if ( job ) {

			const v = job.vessel;
			if ( job.phase !== 'pickup' ) {

				const zone = DOCK_ZONES[ job.zone ];
				const c = zoneCheck( zone, v.body, v.def );
				job.check = c;
				this.catchLines( job, zone, c );
				job.holdT = c.ok ? job.holdT + dt : 0;
				if ( job.holdT >= HOLD_S ) this.complete();

			}

		}

		if ( this.finished ) this.finished.t -= dt;
		this.updateCard();
		this.updateWaypoint();

	}

	// ---------------------------------------------------------------- on the water: buoys and dolphins

	// the deepwater berth's breasting dolphins: three piles under a concrete cap, with a fender on the berth side,
	// solid to the boats and the vessels
	buildDolphins() {

		const app = this.app;
		if ( ! app.scene ) return;
		for ( const zone of Object.values( DOCK_ZONES ) ) {

			const ds = dolphinsOf( zone );
			if ( ! ds.length ) continue;
			const parts = [];
			for ( const d of ds ) {

				const add = ( geo, style, x, y, z, ry = 0 ) => parts.push( prepare( geo, { ...style, matrix: mat4( d.x + x * Math.cos( zone.yaw ) + z * Math.sin( zone.yaw ), y, d.z - x * Math.sin( zone.yaw ) + z * Math.cos( zone.yaw ), 0, zone.yaw + ry, 0, 1, 1, 1, 'YXZ' ) } ) );
				for ( const [ px, pz ] of [ [ - 0.7, - 0.7 ], [ - 0.7, 0.7 ], [ 0.6, 0 ] ] ) add( cylinder( 0.42, 0.42, 10.5, 12 ), { color: 0x3b3a36, rough: 0.85 }, px, - 3.2, pz );
				add( box( 2.8, 0.9, 3.0 ), { color: 0xb8b2a4, rough: 0.9 }, 0, 2.15, 0 );
				add( box( 0.35, 1.4, 2.4 ), { color: 0x151515, rough: 0.95 }, 1.55, 1.2, 0 ); // the fender, facing the berth
				add( cylinder( 0.16, 0.2, 0.5, 10 ), { color: 0xd8a018, rough: 0.5, metal: 0.4 }, - 0.4, 2.85, 0 ); // a bollard
				if ( app.colliders ) app.colliders.addCylinder( d.x, d.z, 1.75, - 9, 3.2, { tag: 'dolphin' } );

			}

			const mesh = new Mesh( mergePrepared( parts ), createPropMaterial( 'dolphins' ) );
			mesh.name = 'dolphins-' + zone.id;
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			app.scene.add( mesh );

		}

	}

	// a zone's buoys: yellow spar buoys with an orange ball at its corners (and halfway along a berth's sides)
	zoneBuoys( zone ) {

		let m = this.zoneMarks.get( zone.id );
		if ( m || ! this.app.scene ) return m || null;
		const c = Math.cos( zone.yaw ), n = Math.sin( zone.yaw );
		const pts = [ [ 1, 1 ], [ - 1, 1 ], [ 1, - 1 ], [ - 1, - 1 ] ];
		if ( zone.kind !== 'anchorage' ) pts.push( [ 1, 0 ], [ - 1, 0 ] );
		const parts = [];
		for ( const [ sx, sz ] of pts ) {

			const lx = sx * ( zone.hw + 0.6 ), lz = sz * ( zone.hl + 0.6 );
			const x = zone.x + lx * c + lz * n, z = zone.z - lx * n + lz * c;
			// keep clear of the dolphins
			if ( dolphinsOf( zone ).some( ( d ) => Math.hypot( d.x - x, d.z - z ) < 3 ) ) continue;
			parts.push( prepare( cylinder( 0.32, 0.4, 3.2, 12 ), { color: 0xf2c418, rough: 0.55 } ).translate( x, 0.0, z ) );
			parts.push( prepare( cylinder( 0.34, 0.34, 0.3, 12 ), { color: 0x1a1a1a, rough: 0.7 } ).translate( x, 1.0, z ) );
			parts.push( prepare( sphere( 0.32, 12, 8 ), { color: 0xff7a1a, rough: 0.5 } ).translate( x, 1.9, z ) );

		}

		m = new Mesh( mergePrepared( parts ), createPropMaterial( 'zoneBuoys' ) );
		m.name = 'zone-buoys-' + zone.id;
		m.castShadow = true;
		m.visible = false;
		this.app.scene.add( m );
		this.zoneMarks.set( zone.id, m );
		return m;

	}

	// show the marks for a job (null: none): the destination's buoys (and the pickup berth's, while picking up),
	// the minimap markers
	marks( job ) {

		for ( const m of this.zoneMarks.values() ) m.visible = false;
		if ( job ) {

			const drop = this.zoneBuoys( DOCK_ZONES[ job.zone ] );
			if ( drop ) drop.visible = true;

		}

		const map = this.game.minimap;
		if ( ! map || ! map.addMarker ) return;
		if ( ! this._pick ) {

			this._pick = map.addMarker( { id: 'job-pick', kind: 'job-pick', icon: '', pos: () => {

				const j = this.active;
				return j && j.phase === 'pickup' && j.vessel.active ? j.vessel.pos : null;

			} } );
			this._drop = map.addMarker( { id: 'job-drop', kind: 'job-drop', icon: '', pos: () => {

				const j = this.active;
				return j ? DOCK_ZONES[ j.zone ] : null;

			} } );

		}

	}

	// ---------------------------------------------------------------- the job card and the waypoint

	ensureUI() {

		if ( this.card || typeof document === 'undefined' || ! document.head ) return !! this.card;
		const ui = this.app.ui && this.app.ui.ui;
		if ( ! ui ) return false;
		const style = h( 'style' );
		style.textContent = CSS;
		document.head.append( style );
		const hud = ui.hud || ui.root;
		this.card = h( 'div', 'ww-job tw-glass', `<div class="ww-job-kind"></div><h3></h3><div class="ww-job-do"></div><div class="ww-job-hint"></div>
			<div class="ww-job-hold"><span></span></div><div class="ww-job-meta"><span class="ww-job-pay"></span><span class="ww-job-time"></span></div>` );
		this.wp = h( 'div', 'ww-wp', '<i></i><b></b><span></span>' );
		hud.append( this.card, this.wp );
		const q = ( s ) => this.card.querySelector( s );
		this.el = { kind: q( '.ww-job-kind' ), title: q( 'h3' ), todo: q( '.ww-job-do' ), hint: q( '.ww-job-hint' ), hold: q( '.ww-job-hold > span' ), pay: q( '.ww-job-pay' ), time: q( '.ww-job-time' ), wpText: this.wp.querySelector( 'span' ), wpArrow: this.wp.querySelector( 'b' ) };
		return true;

	}

	set( el, key, text ) {

		if ( el[ '__t' ] === text ) return;
		el[ '__t' ] = text;
		el.textContent = text;

	}

	updateCard() {

		if ( ! this.ensureUI() ) return;
		const job = this.active, fin = this.finished && this.finished.t > 0 ? this.finished : null, E = this.el;
		const on = !! ( job || fin );
		this.card.classList.toggle( 'is-on', on );
		if ( ! on ) return;
		this.card.classList.toggle( 'is-done', !! ( ! job && fin && fin.ok ) );
		this.card.classList.toggle( 'is-failed', !! ( ! job && fin && ! fin.ok ) );
		if ( ! job ) {

			this.card.classList.remove( 'is-holding' );
			this.set( E.kind, 'k', fin.ok ? 'Delivered' : 'Job failed' );
			this.set( E.title, 't', fin.job.title );
			this.set( E.todo, 'd', fin.ok ? `Paid $${ fin.pay.toLocaleString() } · +${ fin.rep } reputation` : `${ fin.why } · ${ fin.fee ? `$${ fin.fee.toLocaleString() } to the owner · ` : '' }${ fin.rep } reputation` );
			this.set( E.hint, 'h', fin.rank ? `Promoted to ${ fin.rank }! See what it opens at harbour services (U)` : 'New jobs at harbour services (U)' );
			this.set( E.pay, 'p', '' );
			this.set( E.time, 'm', '' );
			return;

		}

		const v = job.vessel, zone = DOCK_ZONES[ job.zone ];
		this.set( E.kind, 'k', KIND_NAMES[ job.kind ] );
		this.set( E.title, 't', `${ job.title } · ${ v.name }` );
		let todo, hint = '';
		const lines = this.game.towing.linesOn( v ).length;
		if ( job.phase === 'pickup' ) {

			const g = this.guide( job ), d = farText( g ? g.d : this.distTo( v.pos ) );
			todo = OUT_THERE.has( job.kind ) ? `Find her (yellow marker) · ${ d }` : `Pick her up at ${ job.fromName } · ${ d }${ g && g.via ? ' by sea' : '' }`;
			if ( v.state === 'aground' ) hint = 'Aground: pull her off gently, she tears open on a snatch';
			else if ( v.leak > 0 ) hint = `Leaking: ${ Math.round( v.integrity * 100 ) }% afloat`;
			else if ( job.kind === 'pilot' ) hint = 'A heavy ship: two lines (G at her side with your bow) to push and pull';
			else if ( job.kind === 'salvage' ) hint = 'A heavy ship: take up the strain gently, a long line rides the swell';

		} else {

			const c = job.check || { inside: false };
			const g = this.guide( job ), d = g ? g.d : Math.hypot( v.body.x - zone.x, v.body.z - zone.z );
			const held = job.caught && v.body.moor;
			todo = c.inside ? `In ${ zone.name }` : `Bring her to ${ zone.name } · ${ farText( d ) }${ g && g.via ? ' by sea' : '' }`;
			if ( c.inside && ! c.aligned ) hint = 'Line her up with the berth';
			else if ( c.ok ) hint = held ? ( zone.kind === 'anchorage' ? 'Anchored · steady…' : 'Lines ashore · steady…' ) : 'Hold her still…';
			else if ( held ) hint = zone.kind === 'anchorage' ? 'Her anchor is down · let her settle' : 'The dock hands have her lines · let her settle';
			else if ( c.inside ) hint = `Slow her to under ${ U.kn( CATCH_SPEED ) }: ${ zone.kind === 'anchorage' ? 'she lets go her anchor' : 'the dock hands take her lines' }`;
			else if ( ! lines ) hint = v.state === 'aground' ? 'Aground!' : 'No line on her';
			else if ( v.leak > 0 ) hint = `Leaking: ${ Math.round( v.integrity * 100 ) }% afloat`;
			else if ( v.state === 'aground' ) hint = 'Aground: ease her off';

		}

		this.set( E.todo, 'd', todo );
		this.set( E.hint, 'h', hint );
		this.card.classList.toggle( 'is-holding', job.holdT > 0 );
		E.hold.style.width = `${ Math.min( 100, job.holdT / HOLD_S * 100 ).toFixed( 0 ) }%`;
		const knocks = v.knocked - job.knock0;
		this.set( E.pay, 'p', `$${ this.payNow( job ).toLocaleString() }${ knocks > 0.005 ? ` · dents ${ Math.round( knocks * 100 ) }%` : '' }` );
		const left = job.timeS - this.elapsed( job );
		this.set( E.time, 'm', job.clockAt === null ? `${ clock( job.timeS ) } once on your line` : left >= 0 ? `${ clock( left ) } left` : `late ${ clock( - left ).slice( 1 ) }` );
		E.time.classList.toggle( 'is-late', job.clockAt !== null && left < 0 );

	}

	// clear water all along the straight line from a to b (the ends aside: a berth can lie in the shallows)
	clearWater( a, b ) {

		const T = this.app.terrainData;
		if ( ! T ) return true;
		const n = Math.ceil( Math.hypot( b.x - a.x, b.z - a.z ) / 10 );
		for ( let k = 1; k < n; k ++ ) if ( - T.heightAt( a.x + ( b.x - a.x ) * k / n, a.z + ( b.z - a.z ) * k / n ) < 2.5 ) return false;
		return true;

	}

	// the way by water from p to a dock zone: { x, z, d, via }, the next point to make for (the zone itself when the
	// straight line to it is clear water, else the best turning point in clear sight of the sea lanes into it,
	// Jobs.lanesInto) and the distance left by water. Worked out again twice a second or after 15 m
	wayTo( p, zoneId ) {

		const w = this._way;
		if ( w && w.zoneId === zoneId && this.time - w.t < 0.5 && Math.hypot( p.x - w.px, p.z - w.pz ) < 15 ) return w;
		const Z = DOCK_ZONES[ zoneId ];
		let best = { x: Z.x, z: Z.z, d: Math.hypot( Z.x - p.x, Z.z - p.z ), via: false };
		if ( ! this.clearWater( p, Z ) ) {

			for ( const c of lanesInto( zoneId ) ) {

				const d = Math.hypot( c.x - p.x, c.z - p.z ) + c.rest;
				if ( ( ! best.via || d < best.d ) && this.clearWater( p, c ) ) best = { x: c.x, z: c.z, d, via: true };

			}

		}

		this._way = { ...best, zoneId, t: this.time, px: p.x, pz: p.z };
		return this._way;

	}

	// where the job card and the marker send you: { x, z, d, via, label, zone } (null: nowhere just now). Picking up a
	// barge or a ship at her berth, and towing her to a zone, it goes by sea round the island
	guide( job ) {

		const v = job.vessel;
		if ( job.phase === 'pickup' ) {

			const tug = this.app.boatCtl.position;
			const from = job.from && DOCK_ZONES[ job.from ];
			if ( from && Math.hypot( v.pos.x - from.x, v.pos.z - from.z ) < 40 ) {

				const w = this.wayTo( tug, job.from );
				if ( w.via ) return { ...w, label: `${ v.name } · by sea`, zone: false };

			}

			return { x: v.pos.x, z: v.pos.z, d: this.distTo( v.pos ), via: false, label: v.name, zone: false };

		}

		const c = job.check;
		if ( c && c.inside ) return null;
		const z = DOCK_ZONES[ job.zone ], w = this.wayTo( v.body, job.zone );
		return { ...w, label: w.via ? `${ z.label } · by sea` : z.label, zone: true };

	}

	// a marker over the target (the vessel to pick up, then the destination, or the next turning point on the way
	// there by sea), at the screen's edge when off it
	updateWaypoint() {

		if ( ! this.wp ) return;
		const job = this.active, cam = this.app.camera;
		let target = null, zone = false, label = '', way = null;
		if ( job ) {

			way = this.guide( job );
			if ( way ) {

				const v = job.vessel, onHer = job.phase === 'pickup' && ! way.via;
				target = _v.set( way.x, onHer ? v.group.position.y + v.labelY + 2.5 : 4, way.z );
				zone = way.zone;
				label = way.label;

			}

		}

		const p = this.app.player;
		const show = !! target && ( p.mode === 'boat' || p.mode === 'deck' );
		this.wp.classList.toggle( 'is-on', show );
		if ( ! show ) return;
		this.wp.classList.toggle( 'is-zone', zone );
		const hud = this.wp.parentElement, W = hud.clientWidth || innerWidth, H = hud.clientHeight || innerHeight;
		this.set( this.el.wpText, 'w', `${ label } · ${ farText( way.d ) }` );
		// the target in the camera's frame
		cam.updateMatrixWorld();
		const e = cam.matrixWorld.elements;
		_r.set( e[ 0 ], e[ 1 ], e[ 2 ] );
		_u.set( e[ 4 ], e[ 5 ], e[ 6 ] );
		_f.set( - e[ 8 ], - e[ 9 ], - e[ 10 ] );
		const dx = target.x - cam.position.x, dy = target.y - cam.position.y, dz = target.z - cam.position.z;
		const fwd = dx * _f.x + dy * _f.y + dz * _f.z;
		let sx, sy, edge = false;
		if ( fwd > 0.5 ) {

			const q = _v.set( target.x, target.y, target.z ).project( cam );
			sx = q.x; sy = q.y;
			edge = Math.abs( sx ) > 0.92 || Math.abs( sy ) > 0.88;

		} else edge = true;

		if ( edge ) {

			// toward it across the screen, from the middle out to the edge
			let ax = dx * _r.x + dy * _r.y + dz * _r.z, ay = dx * _u.x + dy * _u.y + dz * _u.z;
			if ( fwd > 0.5 ) {

				ax = sx; ay = sy;

			}

			const l = Math.hypot( ax, ay ) || 1;
			ax /= l; ay /= l;
			const k = Math.min( 0.9 / Math.max( 1e-3, Math.abs( ax ) ), 0.82 / Math.max( 1e-3, Math.abs( ay ) ) );
			sx = ax * k; sy = ay * k;
			this.el.wpArrow.style.transform = `rotate(${ Math.atan2( - ay, ax ) - Math.PI / 4 }rad)`; // the chevron points down-right unrotated

		}

		this.wp.classList.toggle( 'is-edge', edge );
		const px = ( sx * 0.5 + 0.5 ) * W, py = ( - sy * 0.5 + 0.5 ) * H;
		this.wp.style.transform = `translate(${ px.toFixed( 1 ) }px, ${ py.toFixed( 1 ) }px)`;
		// the label stays on the screen: centred under the marker, slid in from an edge (its width read twice a
		// second, not every frame: a read forces a layout)
		this._lwT = ( this._lwT || 0 ) - 1;
		if ( this._lwT <= 0 || ! this._lw ) {

			this._lwT = 30;
			this._lw = this.el.wpText.offsetWidth || 120;

		}

		const m = 8, lw = this._lw, shift = Math.max( m - px, Math.min( W - m - px - lw, - lw / 2 ) );
		const tf = `translateX(${ shift.toFixed( 0 ) }px)`;
		if ( this._lwTf !== tf ) {

			this._lwTf = tf;
			this.el.wpText.style.transform = tf;

		}

	}

}

// for the board: a one-line summary of an offer's numbers
export function offerLine( job ) {

	const zone = DOCK_ZONES[ job.zone ], type = VESSEL_TYPES[ job.type ];
	const where = job.kind === 'rescue' ? `${ farText( job.dist ) } out in ${ job.where || `band ${ job.tier }` } → ${ zone.name }`
		: job.kind === 'salvage' ? `the Deep Water → ${ zone.name }, ${ farText( job.dist ) }`
			: `${ job.fromName } → ${ zone.name } · ${ farText( job.dist ) }`;
	return `${ type.label }, ${ Math.round( type.mass / 1000 ) } t · ${ where } · ${ clock( job.timeS ) }`;

}

export { toZone };
