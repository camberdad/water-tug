import { STAND } from './FishStand.js';
import { DOCK_KIOSK } from './Harbours.js';

// First-play guide:
//  - an intro (4 cards) the first time the game starts, after the start overlay: the goal, towing, the
//    fishing on the side, and getting around: where your tug, the harbour office and Joe are (live
//    direction and distance; their markers pulse on the minimap). Enter / Space / click: next, Esc: skip.
//    Replay from the help (F1).
//  - one-time tips the first time something happens (rod out, first nibble, fish on, first catch,
//    full cooler, next to the boat, at Joe's, at Marta's; and the towing: a job taken, a bitt in reach,
//    a line made fast, a hard strain, the tow in the zone, the first delivery), in a card above the minimap.
// Seen state in localStorage ('watertug.guide'), wrapped in try/catch.
//   const guide = new Guide( ui, game, minimap );  guide.update( dt );  guide.replay()

const KEY = 'watertug.guide';

const CSS = /* css */`
.gm-guide { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; opacity: 0; visibility: hidden;
	background: radial-gradient(70% 70% at 50% 50%, rgba(4, 10, 16, 0.2), rgba(4, 10, 16, 0.55));
	transition: opacity 420ms var(--tw-ease), visibility 0s linear 420ms; }
.gm-guide.is-on { opacity: 1; visibility: visible; pointer-events: auto; transition: opacity 420ms var(--tw-ease), visibility 0s; }
.gm-guide-card { width: min(calc(480 * var(--tw-u)), calc(100vw - 2 * var(--tw-edge))); padding: var(--tw-5) var(--tw-5) var(--tw-4); border-radius: var(--tw-r-lg);
	color: var(--tw-ink); font: 500 var(--tw-fs-md) var(--tw-font); transform: translateY(calc(10 * var(--tw-u))); transition: transform 520ms var(--tw-ease); }
.gm-guide.is-on .gm-guide-card { transform: none; }
.gm-guide-eyebrow { font-size: var(--tw-fs-xs); font-weight: 600; letter-spacing: 0.22em; text-transform: uppercase; color: var(--tw-sun); }
.gm-guide-card h2 { margin: var(--tw-2) 0 var(--tw-3); font-size: calc(24 * var(--tw-u)); font-weight: 600; letter-spacing: -0.01em; line-height: 1.2; }
.gm-guide-body { color: var(--tw-ink-2); line-height: 1.55; }
.gm-guide-body p { margin: 0 0 var(--tw-3); }
.gm-guide-body b { color: var(--tw-ink); font-weight: 600; }
.gm-guide-list { display: grid; gap: calc(7 * var(--tw-u)); margin: 0 0 var(--tw-3); }
.gm-guide-row { display: grid; grid-template-columns: calc(92 * var(--tw-u)) 1fr; gap: var(--tw-3); align-items: baseline; }
.gm-guide-row .k { display: flex; flex-wrap: wrap; gap: 3px; }
.gm-guide-row kbd { font: 600 var(--tw-fs-xs) var(--tw-mono); color: var(--tw-ink); padding: 1px calc(6 * var(--tw-u)); border-radius: calc(4 * var(--tw-u));
	border: 1px solid var(--tw-line-2); background: var(--tw-fill); }
.gm-guide-where { display: grid; gap: var(--tw-2); margin: var(--tw-1) 0 var(--tw-3); }
.gm-guide-where div { display: flex; align-items: center; gap: var(--tw-3); padding: var(--tw-2) var(--tw-3); border-radius: var(--tw-r-md); background: var(--tw-fill); border: 1px solid var(--tw-line); }
.gm-guide-where i { width: calc(12 * var(--tw-u)); height: calc(12 * var(--tw-u)); border-radius: 50%; flex: none; box-shadow: 0 0 0 1.5px rgba(255,255,255,0.8); }
.gm-guide-where .is-joe i { background: var(--tw-sun); }
.gm-guide-where .is-marta i { background: var(--tw-aqua); }
.gm-guide-where .is-tug i { background: #f2efe6; }
.gm-guide-where .is-office i { background: #ff9a5a; }
.gm-guide-where span { flex: 1; }
.gm-guide-where em { font-style: normal; font-family: var(--tw-mono); font-size: var(--tw-fs-sm); color: var(--tw-ink-2); white-space: nowrap; }
.gm-guide-foot { display: flex; align-items: center; justify-content: space-between; gap: var(--tw-3); margin-top: var(--tw-4); }
.gm-guide-dots { display: flex; gap: 6px; }
.gm-guide-dots span { width: 6px; height: 6px; border-radius: 50%; background: var(--tw-fill-2); transition: background var(--tw-med), width var(--tw-med) var(--tw-ease); }
.gm-guide-dots span.is-on { width: 18px; border-radius: 3px; background: var(--tw-sun); }
.gm-guide-btns { display: flex; align-items: center; gap: var(--tw-2); }
.gm-guide-hint { color: var(--tw-ink-3); font-size: var(--tw-fs-xs); margin-right: var(--tw-2); }
.gm-coach { position: absolute; right: var(--tw-edge); bottom: calc(var(--tw-edge) + 184 * var(--tw-u) + var(--tw-3)); width: min(calc(290 * var(--tw-u)), calc(100vw - 2 * var(--tw-edge)));
	padding: var(--tw-3) var(--tw-4); border-radius: var(--tw-r-lg); color: var(--tw-ink); font: 500 var(--tw-fs-sm) var(--tw-font); line-height: 1.5;
	pointer-events: none; opacity: 0; transform: translateY(calc(8 * var(--tw-u))); visibility: hidden;
	transition: opacity 360ms var(--tw-ease), transform 480ms var(--tw-ease), visibility 0s linear 480ms, right var(--tw-slow) var(--tw-ease); }
.tw-root[data-panel='open'] .gm-coach { right: calc(var(--tw-panel-w) + 2 * var(--tw-3)); }
.gm-coach.is-on { opacity: 1; transform: none; visibility: visible; transition: opacity 360ms var(--tw-ease), transform 480ms var(--tw-ease), visibility 0s, right var(--tw-slow) var(--tw-ease); }
.gm-coach-eyebrow { display: block; margin-bottom: 3px; font-size: var(--tw-fs-xs); font-weight: 600; letter-spacing: 0.2em; text-transform: uppercase; color: var(--tw-aqua); }
.gm-coach b { color: var(--tw-ink); font-weight: 600; }
.gm-coach kbd { font: 600 var(--tw-fs-xs) var(--tw-mono); color: var(--tw-ink); padding: 0 calc(5 * var(--tw-u)); border-radius: calc(4 * var(--tw-u)); border: 1px solid var(--tw-line-2); background: var(--tw-fill); }

.tw-help-guide { display: flex; align-items: center; gap: var(--tw-4); margin-top: var(--tw-4); padding-top: var(--tw-4); border-top: 1px solid var(--tw-line);
	color: var(--tw-ink-2); font-size: var(--tw-fs-sm); line-height: 1.5; }
.tw-help-guide b { color: var(--tw-ink); }
.tw-help-guide .gm-btn { flex: none; }
@media (max-height: 860px) { .gm-coach { right: calc(var(--tw-edge) + 58 * var(--tw-u)); } }
@media (max-width: 640px) { .tw-help-guide { flex-direction: column; align-items: flex-start; } .gm-coach { bottom: calc(var(--tw-edge) + 128 * var(--tw-u) + var(--tw-3)); } .gm-guide-row { grid-template-columns: calc(78 * var(--tw-u)) 1fr; } }
@media (prefers-reduced-motion: reduce) { .gm-guide-card, .gm-coach { transform: none !important; } }
`;

const k = ( ...keys ) => keys.map( ( x ) => `<kbd>${ x }</kbd>` ).join( '' );
const row = ( keys, text ) => `<div class="gm-guide-row"><span class="k">${ keys }</span><span>${ text }</span></div>`;

const CARDS = [
	{
		eyebrow: 'Welcome to Water Tug',
		title: 'Your harbour, your tug',
		body: `<p>You run a <b>tug</b> out of the island harbour. The <b>job board</b> at harbour services (<b>U</b> at the harbour office on the pier, or alongside it in your tug) has the work: barges to haul between the berths and the sea stations, boats <b>broken down</b> or aground out on the water, and freighters to bring in to the deepwater berth. Take a job, get a line on her and bring her in. Jobs well done raise your rank, and each rank opens a bigger tug at the <b>Shipyard</b>: bigger tugs, bigger jobs.</p>
			<p>Towing is a heavy job: a loaded barge outweighs your tug many times over. It takes your whole pull to get her moving, and once she's moving she <b>keeps going</b> when you stop. Hit her and both hulls take the knock. Snatch the towline taut and it can <b>part</b>.</p>`,
	},
	{
		eyebrow: 'Towing',
		title: 'Make fast, take the strain',
		body: `<div class="gm-guide-list">
			${ row( k( 'G' ), 'Bring your <b>tow post</b> (the yellow bollard on the stern) close to a vessel’s <b>bow or stern</b>, moving with her, and make the towline fast. Nose your bow up to a bitt for the <b>bow line</b>. G with nothing in reach casts off' ) }
			${ row( k( 'Hold', 'Q' ), '<b>Heave in</b> on the winch. It slows under load and stalls past its pull' ) }
			${ row( k( 'Hold', 'Z' ), '<b>Pay out</b>. A long line is springy and takes a jerk well; a short one is stiff and snatches hard' ) }
			${ row( k( 'W' ), 'Take up the slack <b>gently</b>. The <b>strain bar</b> (top right) shows the pull against the line’s breaking load: past it for a moment, the line parts' ) }
			${ row( k( 'S' ), 'A heavy tow carries her way: <b>slow down early</b>, or she runs you down' ) }
			${ row( k( 'X' ), 'Right the tug if a hard pull heels her over' ) }
			${ row( k( 'U' ), '<b>Harbour services</b> alongside the pier, at the dock kiosk or at the sea stations: jobs, fuel and repairs, the Shipyard, your tug\'s Refit and your Career' ) }
			${ row( k( 'Esc' ), '<b>Menu</b>: resume, settings, <b>return to the home dock</b> (not with a tow on) or exit to the title screen. Its <b>Audio</b> tab sets the volumes (M mutes)' ) }
		</div>
		<p style="margin:var(--tw-2) 0 0;color:var(--tw-ink-3);font-size:var(--tw-fs-sm)">The sea gets rougher further out: three bands around the harbour marked by buoys, <b style="color:#e8d24a">Coastal Waters</b>, the <b style="color:#ff9a3a">Open Sea</b> and <b style="color:#ff4a3a">Deep Water</b>. On the minimap your job's vessel blinks yellow and her destination is green. Bring her inside the buoys slow (and lined up, at a berth) and the dock hands take her lines. Knocks and lateness come off the pay. The old fishing gear is still aboard: the rod (R), stern rods (B), the trawl (N, not with a tow on) and diving (C).</p>`,
	},
	{
		eyebrow: 'On the side',
		title: 'Cast, strike, reel',
		body: `<div class="gm-guide-list">
			${ row( k( 'R' ), 'Take out the rod (by the water or on the boat)' ) }
			${ row( k( 'Hold', 'LMB' ), 'Wind up, release to cast. Hold longer to cast farther' ) }
			${ row( k( 'LMB' ), 'Strike when the bobber is <b>pulled under</b> (dips are only nibbles)' ) }
			${ row( k( 'Hold', 'LMB' ), 'Reel in. <b>Let go when the tension turns red</b>, or the line snaps' ) }
			${ row( k( 'RMB' ), 'Reel an empty line back in' ) }
			${ row( k( 'I' ), 'Your cooler and fish log' ) }
		</div>`,
	},
	{
		eyebrow: 'Getting around',
		title: 'Your tug and the harbour office',
		body: `<div class="gm-guide-list">
			${ row( k( 'W', 'A', 'S', 'D' ), 'Move, mouse to look, <kbd>Shift</kbd> to run' ) }
			${ row( k( 'U' ), 'At the <b>harbour office</b> on the pier (the orange <b>U</b> on the map), or alongside the pier in your tug: take a job' ) }
			${ row( k( 'E' ), 'Board your tug, then <kbd>E</kbd> at the wheel to take the helm. Talk to Joe and Marta' ) }
			${ row( k( 'F1' ), 'All controls, and this guide again' ) }
		</div>
		<div class="gm-guide-where">
			<div class="is-office"><i></i><span><b>Harbour office</b> · the kiosk on the pier</span><em data-where="office"></em></div>
			<div class="is-tug"><i></i><span><b>Your tug</b> · alongside the end of the pier</span><em data-where="tug"></em></div>
			<div class="is-joe"><i></i><span><b>Joe</b> · buys fish, by the pier</span><em data-where="joe"></em></div>
		</div>
		<p style="margin:0;color:var(--tw-ink-3);font-size:var(--tw-fs-sm)">They are marked on the map in the lower right. Your first job is waiting on the board.</p>`,
	},
];

const TIPS = {
	rodOut: 'Hold the <b>left mouse button</b> to wind up and release to cast. Try deeper water, around the pier or over the reef.',
	nibble: 'The bobber is dipping: something is <b>nibbling</b>. Wait until it is <b>pulled under</b>, then click to strike.',
	fishOn: '<b>Hold the left mouse button</b> to reel. When the tension needle nears the <b>red</b>, let go until it settles, then reel again.',
	caught: 'Into the cooler (<kbd>I</kbd>). Sell your catch to <b>Joe</b> at the fish stand by the pier: he is on the map.',
	full: 'Your cooler is <b>full</b>. Sell to Joe, or buy a bigger hold from Marta at the chandlery.',
	boat: 'Your tug. <kbd>E</kbd> to board, <kbd>E</kbd> again at the wheel to drive (<kbd>W</kbd><kbd>S</kbd> throttle, <kbd>A</kbd><kbd>D</kbd> steer). Take a job at harbour services: <kbd>U</kbd> aboard alongside the pier, or at the harbour office kiosk (the orange <b>U</b> on the map).',
	job: 'Follow the <b>yellow marker</b> to her. Come in slowly, stern first, and bring your <b>tow post</b> (the yellow bollard aft) within 50 ft of her bow or stern.',
	reach: 'A bitt is in reach: press <kbd>G</kbd> to make the towline fast. Too fast and she can\'t take a line: match her speed first.',
	hitched: 'Made fast. Take up the slack <b>gently</b>: watch the <b>Towline</b> bar top right. <kbd>Q</kbd> heaves in, <kbd>Z</kbd> pays out. Now the <b>green marker</b>: where she goes.',
	strain: 'Ease off! The towline is near its breaking load. Throttle back until the bar drops, or pay out (<kbd>Z</kbd>): a long line is springy.',
	zone: 'She\'s in the buoys. Slow her down and line her up: under 1.6 kn the <b>dock hands take her lines</b>, then a few seconds still and she\'s delivered.',
	delivered: 'Paid! New jobs wait at harbour services. Jobs raise your <b>reputation</b>: your rank opens bigger tugs at the <b>Shipyard</b> (<kbd>U</kbd>).',
	joe: '<b>Joe</b> buys your fish. <kbd>E</kbd> to see what he will pay.',
	marta: '<b>Marta</b> sells upgrades and diesel. <kbd>E</kbd> to see her stock.',
};

const URGENT_TIPS = new Set( [ 'reach', 'hitched', 'strain', 'zone' ] ); // the towing tips that can't wait their turn

const h = ( tag, cls, html ) => {

	const e = document.createElement( tag );
	if ( cls ) e.className = cls;
	if ( html !== undefined ) e.innerHTML = html;
	return e;

};

// compass word for the direction from (x, z) to (tx, tz); north is -z
export function compassWord( x, z, tx, tz ) {

	const a = Math.atan2( tx - x, - ( tz - z ) ); // 0 north, clockwise
	const W = [ 'north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west' ];
	return W[ ( ( Math.round( a / ( Math.PI / 4 ) ) % 8 ) + 8 ) % 8 ];

}

export class Guide {

	constructor( ui, game, minimap = null ) {

		this.ui = ui;
		this.game = game;
		this.minimap = minimap;
		const style = h( 'style' );
		style.textContent = CSS;
		document.head.append( style );

		this.seen = this._load();
		this.el = h( 'div', 'gm-guide tw-interactive', `<div class="gm-guide-card tw-glass" role="dialog" aria-modal="true" aria-live="polite">
			<div class="gm-guide-eyebrow"></div><h2></h2><div class="gm-guide-body"></div>
			<div class="gm-guide-foot"><div class="gm-guide-dots">${ CARDS.map( () => '<span></span>' ).join( '' ) }</div>
			<div class="gm-guide-btns"><span class="gm-guide-hint">Enter · Esc to skip</span><button type="button" class="gm-btn is-ghost gm-guide-skip">Skip</button><button type="button" class="gm-btn gm-guide-next">Next</button></div></div></div>` );
		this.card = this.el.firstChild;
		this.eyebrow = this.el.querySelector( '.gm-guide-eyebrow' );
		this.title = this.el.querySelector( 'h2' );
		this.body = this.el.querySelector( '.gm-guide-body' );
		this.dots = [ ...this.el.querySelectorAll( '.gm-guide-dots span' ) ];
		this.nextBtn = this.el.querySelector( '.gm-guide-next' );
		this.el.querySelector( '.gm-guide-skip' ).addEventListener( 'click', ( e ) => {

			e.stopPropagation();
			this.close();

		} );
		this.nextBtn.addEventListener( 'click', ( e ) => {

			e.stopPropagation();
			this.next();

		} );
		ui.root.append( this.el );

		this.coach = h( 'div', 'gm-coach tw-glass', '<span class="gm-coach-eyebrow">Tip</span><span class="gm-coach-text"></span>' );
		this.coachText = this.coach.lastChild;
		( ui.hud || ui.root ).append( this.coach );

		this.open = false;
		this.step = 0;
		this._wait = this.seen.intro ? - 1 : 0.8; // seconds after the start overlay before the intro
		this._coachT = 0;
		this._queue = [];
		this._whereT = 0;
		this._prev = { lastCatch: game.state.lastCatch };

		// while the intro is up it owns the keyboard and the mouse (capture phase, before the game's input)
		this._onKey = ( e ) => {

			if ( ! this.open ) return;
			if ( e.code === 'Escape' ) this.close();
			else if ( e.code === 'Enter' || e.code === 'Space' || e.code === 'ArrowRight' ) this.next();
			else if ( e.code === 'ArrowLeft' ) this.show( Math.max( 0, this.step - 1 ) );
			else if ( e.code !== 'F1' ) return;
			e.preventDefault();
			e.stopPropagation();

		};

		this._onDown = ( e ) => {

			if ( ! this.open ) return;
			if ( e.target && e.target.closest && e.target.closest( 'button' ) ) return;
			e.preventDefault();
			e.stopPropagation();
			this.next();

		};

		window.addEventListener( 'keydown', this._onKey, true );
		window.addEventListener( 'mousedown', this._onDown, true );

	}

	_load() {

		try {

			return JSON.parse( localStorage.getItem( KEY ) || '{}' ) || {};

		} catch ( e ) {

			return {};

		}

	}

	_save() {

		try {

			localStorage.setItem( KEY, JSON.stringify( this.seen ) );

		} catch ( e ) { /* storage blocked: the guide just shows again next time */ }

	}

	// ---- intro
	show( i ) {

		this.step = i;
		const c = CARDS[ i ];
		this.eyebrow.textContent = c.eyebrow;
		this.title.textContent = c.title;
		this.body.innerHTML = c.body;
		this.dots.forEach( ( d, j ) => d.classList.toggle( 'is-on', j === i ) );
		this.nextBtn.textContent = i === CARDS.length - 1 ? 'To work' : 'Next';
		if ( this.minimap ) this.minimap.highlight( i === CARDS.length - 1 ? [ 'office', 'boat' ] : [] );
		this._whereT = 0;
		if ( ! this.open ) {

			this.open = true;
			this.el.classList.add( 'is-on' );

		}

	}

	next() {

		if ( this.step < CARDS.length - 1 ) this.show( this.step + 1 );
		else this.close();

	}

	close() {

		if ( ! this.open ) return;
		this.open = false;
		this.el.classList.remove( 'is-on' );
		if ( this.minimap ) this.minimap.highlight( [] );
		this.seen.intro = true;
		this._save();

	}

	replay() {

		this.seen = {};
		this._save();
		this._queue.length = 0;
		this._hideCoach();
		if ( this.ui.toggleHelp ) this.ui.toggleHelp( false );
		this.show( 0 );

	}

	// ---- one-time tips
	// urgent: to the front of the queue, cutting short a tip that isn't (the towline is about to part, say)
	tip( id, urgent = false ) {

		if ( this.seen[ id ] || this._queue.includes( id ) || this._current === id ) return;
		if ( ! urgent ) {

			this._queue.push( id );
			return;

		}

		this._queue.unshift( id );
		if ( this._current && ! this._urgent ) this._coachT = Math.min( this._coachT, 0 );

	}

	_hideCoach() {

		this._current = null;
		this.coach.classList.remove( 'is-on' );

	}

	update( dt ) {

		const ui = this.ui, g = this.game, app = g.app, p = app.player;

		// the intro, once the start overlay is gone
		if ( this._wait >= 0 && ! ui._start ) {

			this._wait -= dt;
			if ( this._wait < 0 ) this.show( 0 );

		}

		if ( this.open ) {

			// live direction and distance to the harbour office, your tug and Joe
			this._whereT -= dt;
			if ( this._whereT <= 0 && this.step === CARDS.length - 1 ) {

				this._whereT = 0.25;
				const x = p.position.x, z = p.position.z, bt = app.boatCtl && app.boatCtl.position;
				for ( const [ id, t ] of [ [ 'office', DOCK_KIOSK ], [ 'tug', bt ], [ 'joe', STAND ] ] ) {

					if ( ! t ) continue;
					const el = this.body.querySelector( `[data-where="${ id }"]` );
					if ( el ) el.textContent = `${ Math.round( Math.hypot( t.x - x, t.z - z ) * 3.28084 ) } ft ${ compassWord( x, z, t.x, t.z ) }`;

				}

			}

			return;

		}

		// triggers (edge detected; each tip shows once)
		const rod = g.rod, b = g.bite, prev = this._prev;
		if ( rod.equipped && ! prev.equipped ) this.tip( 'rodOut' );
		if ( b && b.phase === 'nibble' ) this.tip( 'nibble' );
		if ( g.fight && ! prev.fight ) this.tip( 'fishOn' );
		const lc = g.state.lastCatch;
		if ( lc && lc !== prev.lastCatch && lc.kept ) this._afterCard = 'caught';
		if ( this._afterCard && ! ( g.hud && g.hud.catchOpen ) && ! g.landing ) {

			this.tip( this._afterCard );
			this._afterCard = null;

		}

		const s = g.state;
		if ( s.holdKg >= s.stats.holdKg * 0.92 ) this.tip( 'full' );
		if ( p.mode === 'walk' ) {

			const bt = app.boatCtl;
			if ( bt && Math.hypot( bt.position.x - p.position.x, bt.position.z - p.position.z ) < 9 ) this.tip( 'boat' );
			for ( const v of g.vendors ) if ( v.inRange( p.position ) ) this.tip( v.kind === 'buyer' ? 'joe' : 'marta' );

		}

		// the towing, step by step through a first job (the ones that need doing now go first)
		const J = g.jobs, T = g.towing, job = J && J.active, lines = T ? T.lines.length : 0;
		if ( job && ! prev.job ) this.tip( 'job' );
		if ( T && T.reachable && T.reachable.job && T.reachAt === 'stern' && ! lines ) this.tip( 'reach', true );
		if ( lines && ! prev.lines ) this.tip( 'hitched', true );
		if ( T && T.lines.some( ( L ) => L.tension > L.mbl * 0.7 ) ) this.tip( 'strain', true );
		if ( job && job.check && job.check.inside ) this.tip( 'zone', true );
		const fin = J && J.finished;
		if ( fin && fin.ok && fin !== prev.finished ) this.tip( 'delivered' );
		prev.job = !! job;
		prev.lines = lines;
		prev.finished = fin;

		prev.equipped = rod.equipped;
		prev.fight = !! g.fight;
		prev.lastCatch = lc;

		// the coach card: one tip at a time, ~7 s each (not over the catch card or a panel)
		const busy = g.hud && ( g.hud.catchOpen || g.hud.invOpen || g.hud.standOpen || g.hud.sortOpen );
		if ( this._current ) {

			this._coachT -= dt;
			if ( this._coachT <= 0 || busy ) this._hideCoach();

		} else if ( this._queue.length && ! busy ) {

			const id = this._queue.shift();
			this._current = id;
			this._urgent = URGENT_TIPS.has( id );
			this.seen[ id ] = true;
			this._save();
			this.coachText.innerHTML = TIPS[ id ];
			this.coach.classList.add( 'is-on' );
			this._coachT = 7.5;

		}

	}

}
