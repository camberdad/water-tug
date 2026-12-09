import { Vector3, Mesh } from '../../engine/index.js';
import { WORLD } from '../../world/WorldLayout.js';
import { prepare, mergePrepared, cylinder, box } from '../../world/boat/GeoKit.js';
import { PAT, createPropMaterial } from '../GameMaterials.js';
import { MarineFX } from '../../fx/MarineFX.js';
import { ImpactSFX } from '../../audio/ImpactSFX.js';
import { TugHUD } from './TugHUD.js';
import { hullOutline, densify } from './HullContact.js';
import { BOATS, berthX, tugHandling } from '../BoatCatalog.js';
import { createBoatMesh, surfaceY, buildDeckMap, hullVolumeFor } from '../Boats.js';
import { dangerZoneAt, buildDangerBuoys, HARBOUR, WORLD_RADIUS, harbourDistance } from '../DangerZones.js';
import { STATIONS, SERVICE_RADIUS, safeZoneAt, stationNear, buildStations, buildDockKiosk, DOCK_KIOSK, buildDockFenders } from '../Harbours.js';

// Water Tug: the tug itself and the harbour around it (Water Wars' Combat.js with the guns, the other
// boats, the bosses, plunder and the wanted level taken out). It keeps everything that was never about
// fighting:
//   the boat in use        its model, berth, deck, helm, camera, hull outline and handling (setSkin)
//   the tow hook           where the towline is made fast on the boat in use (mounts.hook; Towing.js)
//   hull integrity         collisions dent the tug (damageTug); at zero she is towed back to the yard
//   harbour services       U by the pier, at the dock kiosk or alongside a sea station
//   the sea                the distance bands (DangerZones), the edge of the charted sea, righting the boat
//
// game.ops is this object. The effects (MarineFX) and the synthesised working sounds (ImpactSFX) live
// here too, shared by the towline, the vessels and the fishing gear.

const _v = new Vector3();
const _a = new Vector3();
const DOCK_RADIUS = 45;

// the tug's own collision damage: none below this closing speed (m/s), then this much per m/s over it
export const BUMP_FREE = 1.2;
export const BUMP_DMG = 9;
// the bow is fendered for pushing (Towing.onBowFender): a firmer touch before it dents, and half the damage
export const FENDER_FREE = 2.2;
export const FENDER_DMG = 0.5;
// the yard's fee for towing a sunk tug home and patching her up, by tier (the economy pass: was a fifth of your
// money, which cost a broke skipper nothing and a rich one a fortune): a few minutes of her work
export const TOW_IN_FEE = [ 0, 2000, 4000, 8000, 15000 ];

export class TugOps {

	constructor( game ) {

		this.game = game;
		const app = this.app = game.app;
		this.state = game.state;
		this.fx = new MarineFX( { scene: app.scene, spray: app.spray } );
		this.sfx = new ImpactSFX( app );
		this.time = 0;

		this.dead = false;
		this.deadT = 0;
		this.hurtT = 99;
		this.atDock = false;
		this.hud = null;
		this.dockVendor = { name: 'Harbour office', kind: 'dock', greeting: 'The job board, fuel, repairs, refits and new hulls.' };
		const L = app.boat.lines;
		// the boat in use: the lobster boat or a bought model. stern: the transom (the stern rod holders and
		// the trawl gallows); hook: the towing post the towline is made fast to (Towing.js)
		this.mounts = { stern: new Vector3( 0, L.sheerY( 0 ) + 0.05, L.zAft + 0.45 ), hook: new Vector3() };
		this._sternLobster = this.mounts.stern.clone();
		this.hitHalf = new Vector3( 1.55, 1.9, 4.15 ); // half extents of the hull box (the stern gear spreads over it)
		this._hitHalfLobster = this.hitHalf.clone();
		this.skinMesh = null;
		this._skinId = 'lobster';
		this.placeHook();
		this.post = this.buildTowPost();
		app.boat.group.add( this.post );
		// the distance bands around the harbour: buoy rings at their borders, and where the player is
		this.buoys = buildDangerBuoys( app.scene, app.terrainData );
		this.zone = null;
		// the harbour and the eight sea stations (harbour services at each)
		this.stations = buildStations( app.scene, app.colliders );
		// a harbour services kiosk at the end of the main dock (U on foot)
		this.kiosk = buildDockKiosk( app.scene, app.colliders );
		// the dock is solid to boats: a fender line around it and rubber bumpers on its sides
		this.fenders = buildDockFenders( app.scene, app.colliders, app.terrainData );
		this.applyHullOutline( BOATS.lobster );
		this.stationList = STATIONS;
		this.safe = null;
		this.stationVendors = new Map( STATIONS.map( ( s ) => [ s.id, { name: s.name, kind: 'dock', greeting: 'Tie up alongside: the job board, fuel, repairs and refits.' } ] ) );
		this.service = null; // the vendor of the service point alongside, or null
		this.applyGear();

	}

	// ---------------------------------------------------------------- the boat in use

	applyGear() {

		if ( this.state.boat !== this._skinId ) this.setSkin( this.state.boat );

	}

	// the towing post: a short steel bollard with a crosshead, painted yellow, on the boat's centre line
	// where mounts.hook says (its top is where the towline leaves the boat)
	buildTowPost() {

		const parts = [
			prepare( cylinder( 0.11, 0.13, 0.42, 12 ), { color: 0xd8a018, rough: 0.45, metal: 0.4, pattern: PAT.rusty } ),
			prepare( cylinder( 0.15, 0.15, 0.05, 12 ), { color: 0xd8a018, rough: 0.45, metal: 0.4, pattern: PAT.rusty } ),
			prepare( box( 0.5, 0.07, 0.07 ), { color: 0x2a2a2a, rough: 0.5, metal: 0.6 } ),
		];
		parts[ 0 ].translate( 0, - 0.21, 0 );
		parts[ 1 ].translate( 0, 0.02, 0 );
		parts[ 2 ].translate( 0, - 0.08, 0 );
		const m = new Mesh( mergePrepared( parts ), createPropMaterial( 'towPost' ) );
		m.name = 'tow-post';
		m.castShadow = true;
		m.receiveShadow = true;
		m.position.copy( this.mounts.hook );
		return m;

	}

	// the tow hook just inside the stern, a little above the transom cap
	placeHook() {

		const s = this.mounts.stern;
		this.mounts.hook.set( 0, s.y + 0.4, s.z + 0.35 );
		if ( this.post ) this.post.position.copy( this.mounts.hook );

	}

	// show the boat in use: hide the lobster boat's meshes and hang the bought model on its group (the
	// physics stays the lobster boat's, stretched over the model's hull)
	async setSkin( id ) {

		this._skinId = id;
		const def = BOATS[ id ] || BOATS.lobster;
		let mesh = null;
		try {

			mesh = def.model ? await createBoatMesh( id ) : null;

		} catch ( e ) {

			console.warn( 'boat model failed to load', e );
			this.game.toast( `Could not load the ${ def.name } model; showing the old boat`, 3000 );

		}

		if ( this._skinId !== id ) return; // switched again meanwhile
		const app = this.app, boat = app.boat;
		if ( this.skinMesh ) boat.group.remove( this.skinMesh );
		this.skinMesh = mesh;
		if ( mesh ) boat.group.add( mesh );
		for ( const m of Object.values( boat.meshes ) ) m.visible = ! mesh;
		this.mounts.stern.copy( this._sternLobster );
		this.hitHalf.copy( this._hitHalfLobster );
		if ( mesh ) {

			if ( def.hitHalf ) this.hitHalf.fromArray( def.hitHalf );
			// the stern: where the catalogue says, else the deck just inside the transom
			if ( def.stern ) this.mounts.stern.fromArray( def.stern );
			else {

				const sz = - ( def.length || 8 ) / 2 + 1.1;
				const sy = surfaceY( mesh.geometry, 0, sz );
				this.mounts.stern.set( 0, ( sy ?? 1.2 ) + 0.02, sz );

			}

		}

		this.placeHook();
		// the water mask follows the hull in use (no sea drawn inside a bought boat's hull either)
		const sr = app.sceneRenderer, hm = sr && sr.hullMasks && sr.hullMasks.find( ( h ) => h.object === boat.group );
		if ( hm ) {

			if ( ! hm.lobster ) hm.lobster = { geometry: hm.mesh.geometry, box: hm.box, sphere: hm.sphere };
			// the lid sits ~1.1 m over the boat's main deck (a wave crest that rises past it shows the sea
			// on deck), but below a standing player's eyes (inside the volume the mask switches off)
			const lid = mesh ? Math.min( 1.5, Math.max( 0.55, buildDeckMap( mesh.geometry, def.floorMin ?? 0.05, def.deckPlanes || null ).deckY + 1.1 ) ) : 0;
			const vg = mesh ? ( this._hullVols || ( this._hullVols = new Map() ) ).get( id ) || hullVolumeFor( mesh.geometry, lid ) : null;
			if ( vg ) this._hullVols.set( id, vg );
			hm.mesh.geometry = vg || hm.lobster.geometry;
			hm.box = vg ? vg.boundingBox.clone().expandByScalar( 0.05 ) : hm.lobster.box;
			hm.sphere = vg ? vg.boundingSphere : hm.lobster.sphere;

		}

		this.applyHullOutline( def );
		app.player.forceThird = !! mesh;
		// walk on the model's own deck (see Boats.buildDeckMap), at its real height
		app.player.deckMap = mesh ? buildDeckMap( mesh.geometry, def.floorMin ?? 0.05, def.deckPlanes || null ) : null;
		app.player.deckLift = 0;
		// taking the helm: at the boat's own wheel (when known), or around the middle of a bought boat
		app.player.helmAt = mesh && def.helm ? { x: def.helm[ 0 ], z: def.helm[ 1 ] } : null;
		app.player.helmMidR = mesh ? Math.min( 1.6, ( def.beam || 3 ) * 0.3 ) : 0;
		// the camera stands back to suit the boat's size; bigger boats get a more responsive rudder
		app.player.orbitDist = mesh ? Math.max( app.player.orbitDist, 13 * ( def.length || 8.2 ) / 8.2 ) : app.player.orbitDist;
		if ( this._rudderBase === undefined ) this._rudderBase = app.boatCtl.rudderLift;
		app.boatCtl.rudderLift = this._rudderBase * ( def.rudderMul || 1 );
		// how she rides and handles (the superyacht is steadier in the waves; a bigger tug is heavier to drive)
		app.boatCtl.handling = tugHandling( id );
		app.boatCtl.visualLength = mesh && def.length ? def.length : 8.2; // (long hulls tilt and bob less)
		// (the buoyancy spreads over the hull in use, so it rides the waves along its whole length)
		app.boatCtl.setHull( mesh && def.length ? { length: def.length, beam: def.beam } : null );
		this.setBerth( def );
		// someone standing on the deck lands on the new one
		if ( app.player.mode === 'deck' && app.player.deckMap ) {

			const s = app.player.deckMap.nearest( app.player.deckPos.x, app.player.deckPos.z );
			if ( s ) app.player.deckPos.set( s.x, s.y, s.z );

		}

	}

	// the berth by the pier head, far enough out for the boat's own beam. A boat moored at the old berth
	// moves out to the new one.
	setBerth( def ) {

		const bc = this.app.boatCtl, base = WORLD.boatDock.position;
		const x = berthX( def );
		const old = bc.berth.position.clone();
		bc.berth.position.set( x, base.y, base.z );
		if ( bc.moored && ! bc.driven && Math.hypot( bc.mooring.anchor.x - old.x, bc.mooring.anchor.z - old.z ) < 1 ) {

			bc.mooring.anchor.copy( bc.berth.position );
			bc.position.x += x - old.x;

		}

	}

	// the hull outline the boat physics keeps out of the dock and the piles: the boat in use's own size (the
	// lobster boat's when none is given), with points close enough together that nothing slips between
	applyHullOutline( def ) {

		const w = def && def.beam ? def.beam / 2 - 0.05 : 1.4, l = def && def.length ? def.length / 2 - 0.1 : 4.05;
		this.app.boatCtl.outline = densify( hullOutline( w, l ), 0.7 ).map( ( [ x, z ] ) => new Vector3( x, 0.3, z ) );
		this.hullHalf = { w: def && def.beam ? def.beam / 2 : 1.55, l: def && def.length ? def.length / 2 : 4.15 };

	}

	// the tug's waterline outline, for collisions with the vessels (Towing.js)
	get outline() {

		const k = this._skinId + ':' + this.hullHalf.w + ':' + this.hullHalf.l;
		if ( this._outlineKey !== k ) {

			this._outlineKey = k;
			this._outline = hullOutline( this.hullHalf.w, this.hullHalf.l );

		}

		return this._outline;

	}

	// ---------------------------------------------------------------- helpers

	get aboard() {

		const m = this.app.player.mode;
		return m === 'boat' || m === 'deck';

	}

	get atHelm() {

		return this.app.player.mode === 'boat' && ! this.app.freeCam;

	}

	// ---------------------------------------------------------------- per frame

	update( dt ) {

		const app = this.app, game = this.game, s = this.state, p = app.player, inp = app.input, bc = app.boatCtl;
		this.time += dt;
		if ( ! this.hud && game.hud ) this.hud = new TugHUD( app.ui.ui, this );
		const aboard = this.aboard;
		const pos = aboard ? bc.position : p.position;
		this.updateZone( pos, aboard );
		if ( aboard ) this.worldEdge( dt );

		// ---- the hull: the pumps patch her up after a while without a knock; smoke when she is badly hurt
		this.hurtT += dt;
		const st = s.stats;
		if ( ! this.dead && st.repairHPs > 0 && this.hurtT > 6 && s.hullHP < st.hullHP ) s.heal( st.repairHPs * dt );
		const hp = s.hullHP / st.hullHP;
		if ( hp < 0.5 && ! this.dead ) this.fx.smoulder( app.boat.group.localToWorld( _a.set( 0.2, 2.3, - 1.2 ) ), ( 0.5 - hp ) * 2, dt );
		if ( hp < 0.2 && ! this.dead ) this.fx.burn( app.boat.group.localToWorld( _a.set( - 0.3, 1.0, - 2.2 ) ), 0.5, dt );
		if ( this.dead ) this.updateDeath( dt );
		this.updateRighting( dt, aboard, p, inp );
		this.updateDock( inp, p, aboard );

		this.fx.update( dt );
		if ( this.hud ) this.hud.update( dt );

	}

	// a capsized boat rights itself after a moment; X rights a boat that is heeled far over
	updateRighting( dt, aboard, p, inp ) {

		const bc = this.app.boatCtl;
		const upY = _v.set( 0, 1, 0 ).applyQuaternion( bc.quaternion ).y;
		this._capT = upY < 0.3 ? ( this._capT || 0 ) + dt : 0;
		const heeled = upY < 0.8;
		if ( aboard && heeled && ! this.dead ) {

			p.prompt = { key: 'X', text: 'Right the boat' };
			if ( inp.hit( 'KeyX' ) ) this._capT = 99;

		}

		if ( this._capT > 1.5 ) {

			this._capT = 0;
			bc.rightBoat();

		}

	}

	// entering and leaving the distance bands and the sheltered water
	updateZone( pos, aboard ) {

		this.safe = aboard ? safeZoneAt( pos.x, pos.z ) : null;
		const z = dangerZoneAt( pos.x, pos.z );
		if ( z === this.zone ) return;
		const was = this.zone;
		this.zone = z;
		if ( ! aboard ) return;
		const blurb = [ '', 'a light swell; the coastal stations are out here', 'bigger seas and longer tows; Midway Station is the half-way house', 'deep water: the heaviest seas, the biggest ships and the longest hauls' ];
		// (the first time out into each band only: the status card's zone pill shows it after that)
		this._toldTier = this._toldTier || {};
		if ( z && ( ! was || z.tier > was.tier ) && ! this._toldTier[ z.tier ] ) {

			this._toldTier[ z.tier ] = true;
			this.game.toast( `🌊 ${ z.name } · ${ blurb[ z.tier ] }`, 4200 );

		}

	}

	// the charted sea ends WORLD_RADIUS from the harbour: past it the current turns you back
	worldEdge( dt ) {

		const bc = this.app.boatCtl;
		const d = harbourDistance( bc.position.x, bc.position.z );
		if ( d < WORLD_RADIUS ) return;
		const nx = ( HARBOUR.x - bc.position.x ) / d, nz = ( HARBOUR.z - bc.position.z ) / d;
		const out = - ( bc.velocity.x * nx + bc.velocity.z * nz );
		const push = 4 + ( d - WORLD_RADIUS ) * 0.2;
		bc.velocity.x += nx * ( push + Math.max( 0, out ) * 2 ) * dt;
		bc.velocity.z += nz * ( push + Math.max( 0, out ) * 2 ) * dt;
		if ( ( this._edgeT || 0 ) < this.time ) {

			this._edgeT = this.time + 6;
			this.game.toast( 'The edge of the charted sea · the current turns you back', 2600 );

		}

	}

	// ---------------------------------------------------------------- the tug's hull

	// a knock on the tug: dmg hull points (collisions with the vessels, running into the dock). at: where
	// (world), for the sparks; the HUD flashes red
	damageTug( dmg, at = null, normal = null ) {

		if ( this.dead || ! ( dmg > 0 ) ) return;
		const s = this.state;
		s.damage( dmg );
		this.hurtT = 0;
		if ( this.hud ) this.hud.hurt( Math.min( 1, dmg / 20 ) );
		if ( at ) this.fx.hit( at, normal || undefined, Math.min( 1, dmg / 30 ) );
		if ( s.hullHP <= 0 ) this.die();

	}

	die() {

		this.dead = true;
		this.deadT = 0;
		const app = this.app;
		this.sfx.play( app.boatCtl.position, 'crunch', 1.2 );
		app.boatCtl.throttle = 0;
		// whatever was on the hook goes adrift
		if ( this.game.towing ) this.game.towing.castOff( 'The towline was cut as the tug went down' );
		if ( this.hud ) this.hud.showDeath( true );

	}

	updateDeath( dt ) {

		this.deadT += dt;
		const app = this.app, bc = app.boatCtl;
		bc.throttle = 0;
		bc.setInput( 0, 0, dt );
		if ( this.deadT < 3 ) this.fx.smoulder( app.boat.group.localToWorld( _a.set( 0, 1.2, - 1 ) ), 1.2, dt );
		if ( this.deadT < 4 ) return;
		// the yard tows her in and patches her up, for its fee (as much of it as you have); any catch aboard is lost
		const s = this.state;
		const fee = Math.max( 0, Math.min( s.money, TOW_IN_FEE[ s.stats.tier || 1 ] || TOW_IN_FEE[ 1 ] ) );
		const lost = s.inventory.length;
		s.money -= fee;
		s.inventory = [];
		s.hull = null;
		s.fuel = null;
		s.save();
		s.emit();
		bc.reset();
		if ( app.player.mode === 'boat' ) {

			bc.moored = false;
			app.player.camInit = false;

		}

		this.dead = false;
		if ( this.hud ) this.hud.showDeath( false );
		this.game.toast( `Towed back to the yard · repairs and salvage cost $${ fee.toLocaleString() }${ lost ? ` and ${ lost } fish were lost` : '' }`, 5000 );

	}

	// ---------------------------------------------------------------- harbour services

	updateDock( inp, p, aboard ) {

		const hud = this.game.hud;
		const bc = this.app.boatCtl.position, d = WORLD.boatDock.position;
		// alongside the pier in the boat, or on foot at the kiosk on the end of the main dock, or on the pier beside
		// your tug while she lies alongside
		const tugIn = Math.hypot( bc.x - d.x, bc.z - d.z ) < DOCK_RADIUS, onPier = p.mode === 'walk' && p.position.y > 1.6;
		const kiosk = onPier && Math.hypot( p.position.x - DOCK_KIOSK.x, p.position.z - DOCK_KIOSK.z ) < 4.2;
		const byTug = onPier && tugIn && Math.hypot( p.position.x - bc.x, p.position.z - bc.z ) < 9;
		this.atDock = ( aboard && tugIn ) || kiosk || byTug;
		const st = aboard ? stationNear( bc.x, bc.z, SERVICE_RADIUS ) : null;
		this.service = this.atDock ? this.dockVendor : st ? this.stationVendors.get( st.id ) : null;
		const servicesOpen = hud && hud.standOpen && hud.vendor && hud.vendor.kind === 'dock';
		if ( servicesOpen && hud.vendor !== this.service ) hud.closeStand();
		if ( ! this.service || this.dead ) return;
		if ( servicesOpen && hud.vendor === this.service ) {

			p.prompt = { key: 'U', text: 'Close harbour services' };
			if ( inp.hit( 'KeyU' ) ) hud.closeStand();
			return;

		}

		// (at the helm this one is soft: a towline prompt goes over it, Towing.prompt)
		if ( ! p.prompt || p.mode === 'boat' ) p.prompt = { key: 'U', text: ( this.atDock ? 'Harbour services' : this.service.name ) + ( p.mode === 'boat' ? '   ·   E  leave helm' : '' ), soft: p.mode === 'boat' };
		// (on the pier beside her, "E  Board boat" keeps the key: U is named after it)
		else if ( p.mode === 'walk' && p.prompt.key === 'E' && ! p.prompt.text.includes( 'U ' ) ) p.prompt = { ...p.prompt, text: `${ p.prompt.text }   ·   U  harbour services` };
		if ( inp.hit( 'KeyU' ) && hud ) hud.openStand( this.service );

	}

}
