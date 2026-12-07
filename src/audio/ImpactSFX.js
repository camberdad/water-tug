// Water Tug: synthesised working sounds the field-recording bank has none of (Water Wars' gunfire synth,
// re-voiced): hulls bumping and grinding, steel clanks, a towline parting, the winch. Filtered noise
// bursts with a falling sine body, routed into the soundscape's "near" bus (the Impacts & machinery
// volume) so the master volume and mute apply. Quietly does nothing until the soundscape has an
// AudioContext (after the first click).

const PRESETS = {
	// a fendered nudge: soft, low
	bump: { len: 0.35, hp: 60, lp: 900, gain: 0.55, thump: 70, thumpGain: 0.7, decay: 0.12, reach: 40 },
	// hull on hull, hard: a crunch with a deep body
	crunch: { len: 0.9, hp: 80, lp: 2200, gain: 0.9, thump: 48, thumpGain: 0.9, decay: 0.25, reach: 70 },
	// running aground / scraping rock
	grind: { len: 1.4, hp: 150, lp: 1400, gain: 0.6, thump: 38, thumpGain: 0.5, decay: 0.6, reach: 60 },
	// steel on steel
	clank: { len: 0.3, hp: 1800, lp: 9000, gain: 0.35, thump: 900, thumpGain: 0.25, decay: 0.08, reach: 35 },
	// a towline parting under load: a whip crack, then the thrash of the loose end
	snap: { len: 0.6, hp: 1200, lp: 12000, gain: 1.0, thump: 260, thumpGain: 0.6, decay: 0.05, reach: 90 },
	// the winch drum: one ratchet tick
	tick: { len: 0.06, hp: 2500, lp: 8000, gain: 0.18, thump: 1400, thumpGain: 0.08, decay: 0.02, reach: 25 },
	// a heavy hawser coming taut: a short groan
	groan: { len: 0.7, hp: 90, lp: 600, gain: 0.35, thump: 62, thumpGain: 0.45, decay: 0.4, reach: 40 },
};

export class ImpactSFX {

	constructor( app ) {

		this.app = app;
		this.noise = null;
		this._n = 0;
		this._t = 0;

	}

	get ctx() {

		const a = this.app.audio;
		return a && a.ctx && a.near && ! a.muted ? a.ctx : null;

	}

	_noise( ctx ) {

		if ( this.noise && this.noise.sampleRate === ctx.sampleRate ) return this.noise;
		const n = Math.floor( ctx.sampleRate * 2.5 );
		const b = ctx.createBuffer( 1, n, ctx.sampleRate );
		const d = b.getChannelData( 0 );
		let last = 0;
		for ( let i = 0; i < n; i ++ ) {

			const w = Math.random() * 2 - 1;
			last = last * 0.6 + w * 0.4; // a little pinker
			d[ i ] = last * 1.6;

		}

		this.noise = b;
		return b;

	}

	// kind: one of PRESETS; pos (world) for distance attenuation; volume 0..1+
	play( pos, kind = 'bump', volume = 1 ) {

		const ctx = this.ctx;
		if ( ! ctx ) return;
		const P = PRESETS[ kind ] || PRESETS.bump;
		const cam = this.app.camera.position;
		const d = pos ? Math.hypot( pos.x - cam.x, pos.y - cam.y, pos.z - cam.z ) : 0;
		const att = 1 / ( 1 + d / P.reach );
		if ( att < 0.02 ) return;
		// voice limit: a handful a moment (a grinding contact asks every frame)
		const now = ctx.currentTime;
		if ( now - this._t > 0.05 ) {

			this._t = now;
			this._n = 0;

		}

		if ( ++ this._n > 3 ) return;

		const out = this.app.audio.near;
		const g = ctx.createGain();
		const vol = P.gain * att * volume * ( 0.85 + Math.random() * 0.3 );
		g.gain.setValueAtTime( vol, now );
		g.gain.exponentialRampToValueAtTime( Math.max( 1e-4, vol * 0.25 ), now + P.decay );
		g.gain.exponentialRampToValueAtTime( 1e-4, now + P.len );
		// far sounds lose their edge
		const lp = ctx.createBiquadFilter();
		lp.type = 'lowpass';
		lp.frequency.value = P.lp * ( 0.35 + 0.65 * att );
		const hp = ctx.createBiquadFilter();
		hp.type = 'highpass';
		hp.frequency.value = P.hp;
		const src = ctx.createBufferSource();
		src.buffer = this._noise( ctx );
		src.playbackRate.value = 0.9 + Math.random() * 0.2;
		src.connect( hp ).connect( lp ).connect( g ).connect( out );
		src.start( now, Math.random() * 0.5, P.len + 0.05 );

		// the body: a quickly falling sine
		const o = ctx.createOscillator();
		const og = ctx.createGain();
		o.type = 'sine';
		o.frequency.setValueAtTime( P.thump * 2.2, now );
		o.frequency.exponentialRampToValueAtTime( P.thump * 0.5, now + P.len * 0.6 );
		const tv = P.thumpGain * att * volume;
		og.gain.setValueAtTime( tv, now );
		og.gain.exponentialRampToValueAtTime( 1e-4, now + P.len * 0.7 );
		o.connect( og ).connect( out );
		o.start( now );
		o.stop( now + P.len );

	}

}
