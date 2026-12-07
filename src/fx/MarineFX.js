import { Mesh, SphereGeometry, BoxGeometry, Vector3, Quaternion } from '../engine/index.js';
import { G } from '../engine/render/Frame.js';
import { standard } from '../materials/Materials.js';
import { SPRAY } from './Spray.js';
import { LAYERS } from '../core/SceneRenderer.js';

// Water Tug: the short-lived effects of work on the water (Water Wars' CombatFX without the guns):
// hull impacts (a spark flash, flying paint chips and splinters, a puff of smoke), smoke from a damaged
// hull, fire, and water splashes through the ocean's spray particles. Everything is pooled (meshes
// created once, hidden when idle) so nothing allocates while playing and every pipeline is compiled
// behind the loading screen.

const _q = new Quaternion();
const _v = new Vector3();
const _d = new Vector3();
const UP = new Vector3( 0, 1, 0 );

function pool( scene, n, geo, mat, name ) {

	const list = [];
	for ( let i = 0; i < n; i ++ ) {

		const m = new Mesh( geo, mat );
		m.name = name;
		m.visible = false;
		m.castShadow = false;
		m.receiveShadow = false;
		m.frustumCulled = false;
		// blended puffs go in the late pass, over the water
		if ( mat.transparent ) m.layers.set( LAYERS.TRANSPARENT );
		scene.add( m );
		list.push( { mesh: m, live: false } );

	}

	return list;

}

function grab( list ) {

	let best = null;
	for ( const p of list ) {

		if ( ! p.live ) return p;
		if ( ! best || p.age / p.life > best.age / best.life ) best = p; // recycle the oldest

	}

	return best;

}

export class MarineFX {

	constructor( { scene, spray = null } ) {

		this.scene = scene;
		this.spray = spray;

		this.mats = {
			flash: standard( { color: 0x000000, emissive: 0xffd9a0, emissiveIntensity: 70, roughness: 1 } ),
			fire: standard( { color: 0x120400, emissive: 0xff6a1a, emissiveIntensity: 30, roughness: 1, transparent: true, opacity: 0.8, depthWrite: false } ),
			smoke: standard( { color: 0x8a8580, roughness: 1, transparent: true, opacity: 0.42, depthWrite: false } ),
			darkSmoke: standard( { color: 0x262321, roughness: 1, transparent: true, opacity: 0.6, depthWrite: false } ),
			chip: standard( { color: 0x5a4a3a, roughness: 0.9 } ),
		};
		for ( const k in this.mats ) this.mats[ k ].name = 'marine-' + k;

		const ball = new SphereGeometry( 1, 12, 8 );
		const lowBall = new SphereGeometry( 1, 14, 10 );
		this.flashes = pool( scene, 16, ball, this.mats.flash, 'marine-flash' );
		this.fires = pool( scene, 30, lowBall, this.mats.fire, 'marine-fire' );
		this.smokes = pool( scene, 70, lowBall, this.mats.smoke, 'marine-smoke' );
		this.darkSmokes = pool( scene, 40, lowBall, this.mats.darkSmoke, 'marine-dark-smoke' );
		this.chips = pool( scene, 40, new BoxGeometry( 1, 1, 1 ), this.mats.chip, 'marine-chip' );
		this.puffs = [];

	}

	_puff( list, pos, { vel = null, life = 1, s0 = 0.3, s1 = 1, rise = 0, drag = 1.5, spin = 0, kind = 'puff', box = null } = {} ) {

		const p = grab( list );
		if ( p.live ) {

			const i = this.puffs.indexOf( p );
			if ( i >= 0 ) this.puffs.splice( i, 1 );

		}

		p.live = true;
		p.pos = ( p.pos || new Vector3() ).copy( pos );
		p.vel = ( p.vel || new Vector3() ).copy( vel || _v.set( 0, 0, 0 ) );
		p.age = 0;
		p.life = life;
		p.s0 = s0;
		p.s1 = s1;
		p.rise = rise;
		p.drag = drag;
		p.spin = spin;
		p.kind = kind;
		p.box = box;
		p.axis = p.axis || new Vector3();
		p.axis.set( Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5 ).normalize();
		p.mesh.visible = true;
		p.mesh.position.copy( pos );
		p.mesh.scale.setScalar( s0 );
		this.puffs.push( p );
		return p;

	}

	update( dt ) {

		// glowing things are dimmer at night (the exposure opens up)
		const night = G.night.value;
		this.mats.flash.emissiveIntensity = 70 * ( 1 - 0.65 * night );
		this.mats.fire.emissiveIntensity = 30 * ( 1 - 0.6 * night );
		const wind = G.windDir ? G.windDir.value : null;
		for ( let i = this.puffs.length - 1; i >= 0; i -- ) {

			const p = this.puffs[ i ];
			p.age += dt;
			const t = p.age / p.life;
			if ( t >= 1 ) {

				p.live = false;
				p.mesh.visible = false;
				this.puffs.splice( i, 1 );
				continue;

			}

			if ( p.kind === 'chip' ) {

				p.vel.y -= 9.81 * dt;
				p.pos.addScaledVector( p.vel, dt );
				if ( p.pos.y < 0 ) {

					p.pos.y = 0;
					p.vel.set( p.vel.x * 0.3, 0, p.vel.z * 0.3 );

				}

				p.mesh.position.copy( p.pos );
				_q.setFromAxisAngle( p.axis, p.spin * dt );
				p.mesh.quaternion.premultiply( _q );
				const s = p.s0 * ( t > 0.8 ? ( 1 - t ) / 0.2 : 1 );
				p.mesh.scale.set( p.box.x * s, p.box.y * s, p.box.z * s );
				continue;

			}

			p.vel.multiplyScalar( Math.exp( - p.drag * dt ) );
			p.vel.y += p.rise * dt;
			if ( wind && p.kind === 'smoke' ) {

				p.pos.x += wind.x * dt * 1.5;
				p.pos.z += wind.y * dt * 1.5;

			}

			p.pos.addScaledVector( p.vel, dt );
			p.mesh.position.copy( p.pos );
			let s;
			if ( p.kind === 'flash' ) s = p.s0 + ( p.s1 - p.s0 ) * Math.sin( Math.min( 1, t * 1.6 ) * Math.PI );
			else if ( p.kind === 'fire' ) s = ( p.s0 + ( p.s1 - p.s0 ) * Math.sin( t * Math.PI ) ) * ( 0.85 + 0.3 * Math.random() );
			else s = ( p.s0 + ( p.s1 - p.s0 ) * Math.sqrt( t ) ) * ( t > 0.75 ? 1 - ( t - 0.75 ) / 0.25 * 0.85 : 1 );
			p.mesh.scale.setScalar( Math.max( 0.001, s ) );

		}

	}

	// hulls grinding together: a flash of sparks (steel on steel), paint chips and splinters thrown off along
	// the contact normal, and a puff of smoke. power 0..1 (a nudge .. a hard collision)
	hit( pos, normal = UP, power = 0.3 ) {

		this._puff( this.flashes, pos, { life: 0.06 + power * 0.1, s0: 0.08, s1: 0.25 + power * 1.1, kind: 'flash' } );
		const n = Math.round( 1 + power * 7 );
		for ( let i = 0; i < n; i ++ ) {

			_v.set( normal.x + ( Math.random() - 0.5 ) * 1.6, 0.6 + Math.random() * 1.2, normal.z + ( Math.random() - 0.5 ) * 1.6 ).multiplyScalar( 2 + power * 6 );
			const s = 0.05 + Math.random() * 0.07 * ( 1 + power );
			this._puff( this.chips, pos, { vel: _v, life: 1.2 + Math.random(), s0: 1, kind: 'chip', spin: 8 + Math.random() * 12, box: new Vector3( s, s * 0.3, s * 2.4 ) } );

		}

		this._puff( this.smokes, pos, { vel: _v.set( 0, 1, 0 ), life: 0.8 + power, s0: 0.1, s1: 0.3 + power * 1.4, rise: 0.8, kind: 'smoke' } );

	}

	// a fire aboard (a badly holed hull, an engine-room fire): call every frame with its fire points (world)
	burn( pos, intensity, dt ) {

		if ( Math.random() < dt * 14 * intensity ) {

			_v.set( ( Math.random() - 0.5 ) * 0.6, 1 + Math.random(), ( Math.random() - 0.5 ) * 0.6 );
			this._puff( this.fires, _d.copy( pos ).add( _v.set( ( Math.random() - 0.5 ) * 0.8, 0, ( Math.random() - 0.5 ) * 0.8 ) ), { vel: _v.set( 0, 1.5, 0 ), life: 0.4 + Math.random() * 0.5, s0: 0.2, s1: 0.5 + Math.random() * 0.5 * intensity, drag: 1, kind: 'fire' } );

		}

		if ( Math.random() < dt * 6 * intensity ) {

			this._puff( this.darkSmokes, _d.copy( pos ).add( _v.set( 0, 0.8, 0 ) ), { vel: _v.set( ( Math.random() - 0.5 ) * 0.5, 2.2, ( Math.random() - 0.5 ) * 0.5 ), life: 4 + Math.random() * 2, s0: 0.4, s1: 2.2 + Math.random() * 1.5, rise: 0.4, drag: 0.6, kind: 'smoke' } );

		}

	}

	// a damaged (not burning) hull trailing grey smoke
	smoulder( pos, intensity, dt ) {

		if ( Math.random() < dt * 5 * intensity ) {

			this._puff( this.smokes, pos, { vel: _v.set( ( Math.random() - 0.5 ) * 0.3, 1.6, ( Math.random() - 0.5 ) * 0.3 ), life: 2.5 + Math.random() * 1.5, s0: 0.2, s1: 1 + Math.random() * intensity, rise: 0.3, drag: 0.8, kind: 'smoke' } );

		}

	}

	splash( pos, power = 0.3 ) {

		if ( ! this.spray ) return;
		const p = _v.set( pos.x, 0.05, pos.z );
		this.spray.emit( p, _d.set( 0, 3 + power * 9, 0 ), Math.round( 30 + power * 260 ), 0.05 + power * 0.05, SPRAY.SPRAY, { spread: 1 + power * 3.5, jitter: 0.1 + power * 0.8, life: 1.4 + power } );
		this.spray.emit( p, _d.set( 0, 4 + power * 12, 0 ), Math.round( 20 + power * 160 ), 0.02, SPRAY.DROPLET, { spread: 1.5 + power * 4, jitter: 0.1 + power * 0.5 } );
		if ( power > 0.6 ) this.spray.emit( p, _d.set( 0, 1, 0 ), 120, 0.25, SPRAY.MIST, { spread: 2.5, jitter: 1.5, life: 3 } );

	}

	dust( pos, power = 0.3 ) {

		this._puff( this.smokes, pos, { vel: _v.set( 0, 1.5, 0 ), life: 1 + power * 2, s0: 0.1, s1: 0.4 + power * 2.5, rise: 0.2, kind: 'smoke' } );

	}

}
