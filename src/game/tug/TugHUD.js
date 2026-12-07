import { Vector3 } from '../../engine/index.js';
import * as U from '../Units.js';

// Water Tug's HUD on top of the fishing HUD (same look: ui.css tokens, .tw-glass):
//   status card   the tug's hull; with a tow on: the towline's strain (tension against its breaking load,
//                 with the recent peak marked), the line paid out and the speed made good, the tow's own
//                 integrity; the water you are in
//   labels        name, kind, state and integrity over the vessels nearby; "G  towline" when in reach
//   minimap       the sea stations, and every vessel coloured by kind (the one on your line ringed)
//   overlays      a red vignette when the tug takes a knock, the "disabled" screen
const CSS = /* css */`
.ww-status { position: absolute; top: calc(var(--tw-edge) + 50 * var(--tw-u)); right: var(--tw-edge); width: calc(260 * var(--tw-u));
	padding: var(--tw-3) var(--tw-4); border-radius: var(--tw-r-lg); font: 500 var(--tw-fs-sm) var(--tw-font); color: var(--tw-ink-2); pointer-events: none;
	display: grid; gap: calc(6 * var(--tw-u)); transition: right var(--tw-slow) var(--tw-ease), opacity var(--tw-med); }
.tw-root[data-panel='open'] .ww-status { right: calc(var(--tw-panel-w) + 2 * var(--tw-3)); }
.ww-row { display: grid; grid-template-columns: calc(58 * var(--tw-u)) 1fr auto; align-items: center; gap: var(--tw-2); }
.ww-row b { font: 600 var(--tw-fs-sm) var(--tw-mono); color: var(--tw-ink); white-space: nowrap; }
.ww-row .ww-sub { font: 500 var(--tw-fs-xs) var(--tw-mono); color: var(--tw-ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ww-bar { position: relative; height: calc(6 * var(--tw-u)); border-radius: 99px; background: var(--tw-fill-2); overflow: hidden; }
.ww-bar > span { display: block; height: 100%; width: 100%; border-radius: inherit; transition: width 120ms linear; }
.ww-hull > span, .ww-integ > span { background: #7fdc8c; }
.ww-hull.is-mid > span, .ww-integ.is-mid > span { background: var(--tw-sun); }
.ww-hull.is-low > span, .ww-integ.is-low > span { background: var(--tw-coral); animation: ww-blink 0.6s steps(2) infinite; }
.ww-strain { height: calc(8 * var(--tw-u)); overflow: visible; }
.ww-strain > span { background: #6fd6c6; transition: width 60ms linear; }
.ww-strain.is-mid > span { background: var(--tw-sun); }
.ww-strain.is-high > span { background: #ff8a3a; }
.ww-strain.is-over > span { background: var(--tw-coral); animation: ww-blink 0.25s steps(2) infinite; }
.ww-strain > i { position: absolute; top: -2px; bottom: -2px; width: 2px; margin-left: -1px; background: #fff; opacity: 0.8; border-radius: 1px; left: 0; }
.ww-strain > em { position: absolute; top: 0; bottom: 0; width: 1px; left: 100%; background: rgba(255,90,74,0.9); }
.ww-strain-n.is-over { color: var(--tw-coral); }
.ww-tow-row { display: none; }
.ww-status.is-towing .ww-tow-row { display: grid; }
@keyframes ww-blink { 50% { opacity: 0.45; } }
.ww-zone { display: none; margin: 2px calc(-1 * var(--tw-2)) 0; padding: 4px var(--tw-2); border-radius: 8px; background: rgba(40, 120, 170, 0.28);
	color: #b8e2ff; font: 700 var(--tw-fs-xs) var(--tw-font); letter-spacing: 0.06em; text-transform: uppercase; text-align: center; }
.ww-zone.is-on { display: block; }
.ww-zone.is-safe { background: rgba(40, 170, 90, 0.25); color: #a8f0c0; }
.gm-mk.is-station > i { background: #3ee07a; }

.ww-tags { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.ww-tag { position: absolute; left: 0; top: 0; transform: translate(-50%, -100%); display: none; text-align: center; white-space: nowrap;
	font: 600 calc(11 * var(--tw-u)) var(--tw-font); color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,0.9); }
.ww-tag.is-on { display: block; }
.ww-tag small { display: block; font: 500 calc(10 * var(--tw-u)) var(--tw-mono); opacity: 0.75; }
.ww-tag .ww-hp { width: calc(70 * var(--tw-u)); height: 4px; margin: 3px auto 0; border-radius: 3px; background: rgba(0,0,0,0.5); overflow: hidden; }
.ww-tag .ww-hp > span { display: block; height: 100%; background: #7fdc8c; }
.ww-tag.is-barge { color: #ffc27a; }
.ww-tag.is-ship { color: #9fd0ff; }
.ww-tag.is-disabled { color: #ff9a8a; }
.ww-tag.is-towed { color: #6fd6c6; }
.ww-tag.is-job .ww-name::before { content: '★ '; color: #ffcf3a; }
.ww-tag .ww-key { display: inline-block; margin-top: 3px; padding: 1px 6px; border-radius: 4px; background: var(--tw-sun); color: #1a1206; font: 700 10px var(--tw-mono); }

.ww-vig { position: absolute; inset: 0; pointer-events: none; opacity: 0;
	background: radial-gradient(ellipse at center, transparent 45%, rgba(200, 20, 10, 0.55) 100%); }
.ww-dead { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; pointer-events: none;
	background: rgba(5, 3, 2, 0.0); color: #f4ead6; opacity: 0; transition: opacity 1.2s ease, background 3s ease; }
.ww-dead.is-on { opacity: 1; background: rgba(5, 3, 2, 0.88); }
.ww-dead h2 { margin: 0; font: 400 clamp(48px, 8vw, 110px) 'Caveat Brush', var(--tw-font); color: #ff6a4d; text-shadow: 0 4px 30px rgba(0,0,0,0.6); }
.ww-dead p { margin: 0; font: 500 16px 'Kalam', var(--tw-font); color: rgba(244,234,214,0.8); }

.gm-mk[class*='is-vessel'] > i { width: calc(14 * var(--tw-u)); height: calc(14 * var(--tw-u)); margin: calc(-7 * var(--tw-u)) 0 0 calc(-7 * var(--tw-u)); }
.gm-mk.is-vessel-barge > i { background: #ffb347; }
.gm-mk.is-vessel-ship > i { background: #7fbfff; }
.gm-mk.is-vessel-disabled > i { background: #ff6a5a; }
.gm-mk.is-vessel-towed > i { background: #6fd6c6; box-shadow: 0 0 0 2px #fff, 0 0 8px rgba(111, 214, 198, 0.9); }
`;

const h = ( tag, cls, html ) => {

	const e = document.createElement( tag );
	if ( cls ) e.className = cls;
	if ( html !== undefined ) e.innerHTML = html;
	return e;

};

const ANCHOR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="5" r="2"/><path d="M12 7v13M7 11h10M4 14c1 4 4 6 8 6s7-2 8-6"/></svg>';
const _p = new Vector3();
const _f = new Vector3();

// tons-force (short tons, the US unit, 2,000 lbf) from newtons
export const tonsForce = ( n ) => n / 9.80665 * 2.20462 / 2000;
const tons = ( n ) => { const t = tonsForce( n ); return t < 9.95 ? t.toFixed( 1 ) + ' t' : Math.round( t ) + ' t'; };

const STATE_WORDS = { moored: 'moored', adrift: 'adrift', towed: 'on your line', aground: 'aground' };

export class TugHUD {

	constructor( ui, ops ) {

		this.ui = ui;
		this.ops = ops;
		const style = h( 'style' );
		style.textContent = CSS;
		document.head.append( style );
		const hud = ui.hud || ui.root;

		this.status = h( 'div', 'ww-status tw-glass', `
			<div class="ww-row"><span>Hull</span><span class="ww-bar ww-hull"><span></span></span><b class="ww-hull-n">100</b></div>
			<div class="ww-row ww-tow-row"><span>Towline</span><span class="ww-bar ww-strain"><span></span><i></i><em></em></span><b class="ww-strain-n">slack</b></div>
			<div class="ww-row ww-tow-row"><span>Paid out</span><span class="ww-sub ww-len"></span><b class="ww-sog"></b></div>
			<div class="ww-row ww-tow-row"><span class="ww-tow-name">Tow</span><span class="ww-bar ww-integ"><span></span></span><b class="ww-integ-n"></b></div>
			<div class="ww-zone"></div>` );
		const q = ( s ) => this.status.querySelector( s );
		this.zoneEl = q( '.ww-zone' );
		this.hullBar = q( '.ww-hull' );
		this.hullFill = this.hullBar.firstElementChild;
		this.hullN = q( '.ww-hull-n' );
		this.strainBar = q( '.ww-strain' );
		this.strainFill = this.strainBar.firstElementChild;
		this.peakMark = this.strainBar.querySelector( 'i' );
		this.strainN = q( '.ww-strain-n' );
		this.lenEl = q( '.ww-len' );
		this.sogEl = q( '.ww-sog' );
		this.towName = q( '.ww-tow-name' );
		this.integBar = q( '.ww-integ' );
		this.integFill = this.integBar.firstElementChild;
		this.integN = q( '.ww-integ-n' );

		this.tags = h( 'div', 'ww-tags' );
		this.vig = h( 'div', 'ww-vig' );
		this.dead = h( 'div', 'ww-dead', '<h2>Disabled!</h2><p>The tug is holed and taking on water…</p>' );
		hud.append( this.tags, this.vig, this.status, this.dead );
		this._vig = 0;
		this.vesselTags = new Map(); // vessel -> its label
		this.vesselMarks = new Map(); // vessel -> its minimap marker

		const map = ops.game.minimap;
		// the sea stations (harbour services)
		if ( map && map.addMarker ) for ( const s of ops.stationList ) map.addMarker( { id: 'station-' + s.id, kind: 'station', icon: ANCHOR, pos: () => s } );

	}

	hurt( k ) {

		this._vig = Math.min( 1, this._vig + 0.35 + k * 0.6 );

	}

	showDeath( on ) {

		this.dead.classList.toggle( 'is-on', on );

	}

	// a label and a minimap marker for a vessel the first time it is seen
	tagFor( v ) {

		let t = this.vesselTags.get( v );
		if ( t ) return t;
		const el = h( 'div', 'ww-tag', '<span class="ww-name"></span><small></small><div class="ww-hp"><span></span></div><span class="ww-key" style="display:none">G  towline</span>' );
		this.tags.append( el );
		t = { el, name: el.querySelector( '.ww-name' ), sub: el.querySelector( 'small' ), hp: el.querySelector( '.ww-hp > span' ), key: el.querySelector( '.ww-key' ), cls: '' };
		this.vesselTags.set( v, t );
		const map = this.ops.game.minimap;
		if ( map && map.addMarker ) this.vesselMarks.set( v, map.addMarker( { id: 'vessel-' + v.id, kind: 'vessel-' + v.category, icon: '', pos: () => v.active ? v.pos : null } ) );
		return t;

	}

	// a vessel cleared away: her label and her minimap marker go with her
	forget( v ) {

		const t = this.vesselTags.get( v );
		if ( t ) t.el.remove();
		this.vesselTags.delete( v );
		const m = this.vesselMarks.get( v );
		if ( m && this.ops.game.minimap && this.ops.game.minimap.removeMarker ) this.ops.game.minimap.removeMarker( m );
		this.vesselMarks.delete( v );

	}

	update( dt ) {

		const o = this.ops, s = o.state, st = s.stats, app = o.app, towing = o.game.towing;
		const aboard = o.aboard;
		// the strain of the line under the most load; the length of the one the winch works (Q / Z)
		const line = towing && ( towing.mostStrained || towing.line ), winchLine = towing && towing.line;
		const job = o.game.jobs && o.game.jobs.active;
		this.status.style.opacity = aboard || line || job ? '1' : '0';
		const zoneText = o.safe ? `⚓ ${ o.safe.name }` : o.zone ? `${ o.zone.name } · band ${ o.zone.tier }` : '';
		if ( this._zoneText !== zoneText ) {

			this._zoneText = zoneText;
			this.zoneEl.textContent = zoneText;
			this.zoneEl.classList.toggle( 'is-on', !! zoneText );
			this.zoneEl.classList.toggle( 'is-safe', !! o.safe );

		}

		// the tug's hull
		const hp = s.hullHP, max = st.hullHP;
		const k = hp / max;
		this.hullFill.style.width = `${ k * 100 }%`;
		this.hullBar.classList.toggle( 'is-mid', k < 0.6 && k >= 0.3 );
		this.hullBar.classList.toggle( 'is-low', k < 0.3 );
		this.hullN.textContent = `${ Math.ceil( hp ) }/${ max }`;

		// the towline
		this.status.classList.toggle( 'is-towing', !! line );
		if ( line ) {

			const r = line.tension / line.mbl, pk = line.peak / line.mbl;
			this.strainFill.style.width = `${ Math.min( 100, r * 100 ).toFixed( 1 ) }%`;
			this.peakMark.style.left = `${ Math.min( 100, pk * 100 ).toFixed( 1 ) }%`;
			this.strainBar.classList.toggle( 'is-mid', r >= 0.5 && r < 0.75 );
			this.strainBar.classList.toggle( 'is-high', r >= 0.75 && r < 0.9 );
			this.strainBar.classList.toggle( 'is-over', r >= 0.9 );
			this.strainN.textContent = line.tension < 1 ? 'slack' : `${ tons( line.tension ) } · ${ Math.round( r * 100 ) }%`;
			this.strainN.classList.toggle( 'is-over', r >= 0.9 );
			const two = towing.lines.length > 1;
			this.lenEl.textContent = `${ U.ft( winchLine.length ) } of ${ U.ft( winchLine.maxLength ) }${ winchLine.winch ? ( winchLine.winch > 0 ? ' · heaving' : ' · paying out' ) : two ? ' · 2 lines' : winchLine.at === 'bow' ? ' · bow line' : '' }`;
			this.sogEl.textContent = U.kn( line.vessel.speed );
			const v = line.vessel, ik = v.integrity;
			this.towName.textContent = v.def.short || 'Tow';
			this.integFill.style.width = `${ ik * 100 }%`;
			this.integBar.classList.toggle( 'is-mid', ik < 0.6 && ik >= 0.3 );
			this.integBar.classList.toggle( 'is-low', ik < 0.3 );
			this.integN.textContent = `${ Math.ceil( ik * 100 ) }%`;

		}

		// vignette
		this._vig = Math.max( 0, this._vig - dt * 1.6 );
		const low = aboard && k < 0.25 ? 0.25 + 0.15 * Math.sin( o.time * 6 ) : 0;
		this.vig.style.opacity = Math.min( 1, this._vig + low ).toFixed( 3 );

		// vessel labels and minimap markers
		if ( ! towing ) return;
		const cam = app.camera;
		cam.updateWorldMatrix( true, false );
		_f.set( 0, 0, - 1 ).applyQuaternion( cam.quaternion );
		const W = window.innerWidth, H = window.innerHeight;
		for ( const v of towing.vessels ) {

			const t = this.tagFor( v );
			const towed = !! ( line && line.vessel === v );
			const m = this.vesselMarks.get( v );
			const kind = 'vessel-' + ( towed ? 'towed' : v.category );
			if ( m && m._kind !== kind ) {

				m._kind = kind;
				m.el.className = 'gm-mk is-' + kind + ( m.el[ '__gm_c_is-edge' ] ? ' is-edge' : '' );

			}

			let on = v.active && v.group.visible;
			let d = 0;
			if ( on ) {

				_p.set( v.pos.x, v.group.position.y + v.labelY, v.pos.z );
				const dx = _p.x - cam.position.x, dy = _p.y - cam.position.y, dz = _p.z - cam.position.z;
				d = Math.hypot( dx, dy, dz );
				on = d < 480 && dx * _f.x + dy * _f.y + dz * _f.z > 0;

			}

			if ( on ) {

				_p.project( cam );
				on = Math.abs( _p.x ) < 1.2 && Math.abs( _p.y ) < 1.2;

			}

			if ( t.el.__on !== on ) {

				t.el.__on = on;
				t.el.classList.toggle( 'is-on', on );

			}

			if ( ! on ) continue;
			const cls = 'ww-tag is-on is-' + ( towed ? 'towed' : v.category ) + ( v.job ? ' is-job' : '' );
			if ( t.cls !== cls ) {

				t.cls = cls;
				t.el.className = cls;

			}

			t.el.style.transform = `translate(${ ( ( _p.x * 0.5 + 0.5 ) * W ).toFixed( 1 ) }px, ${ ( ( - _p.y * 0.5 + 0.5 ) * H ).toFixed( 1 ) }px) translate(-50%, -100%)`;
			t.el.style.opacity = d > 360 ? ( 1 - ( d - 360 ) / 120 ).toFixed( 2 ) : '1';
			if ( t._name !== v.name ) t.name.textContent = t._name = v.name;
			const sub = `${ v.def.label } · ${ STATE_WORDS[ v.state ] || v.state } · ${ U.ft( d ) }`;
			if ( t._sub !== sub ) t.sub.textContent = t._sub = sub;
			t.hp.style.width = `${ v.integrity * 100 }%`;
			const reach = towing.reachable === v;
			t.key.style.display = reach ? 'inline-block' : 'none';

		}

	}

}
