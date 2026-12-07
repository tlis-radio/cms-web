// Live audio analysis: how much energy the music has right now, per band. The mouth's voice comes from ./vocals.
// Everything runs on an AnalyserNode once per animation frame, so it follows whatever is playing right now.

import {Vocals} from './vocals';

export type AudioState = {
	active: boolean; // something audible is coming in
	energy: number; // 0..1 overall loudness, normalised to the recent peak
	drive: number; // 0..1 how heavy this part of the song is; about 0.4 is the song's normal, 1 is rare
	bass: number; // 0..1 how hard the low end is hitting right now (kicks, bass notes)
	mid: number; // 0..1 the same for the middle (melody, snares, vocals)
	high: number; // 0..1 the same for the top (hats, cymbals)
	rate: number; // bass hits per second, i.e. how fast the music is moving
	voice: number; // 0..1 mouth openness
	singing: number; // 0..1, someone is singing or talking right now (a steady pitch, never a drum)
	bright: number; // 0..1, how much of the voice sits in the upper formants (wide vs round mouth)
};

export const SILENT: AudioState = {active: false, energy: 0, drive: 0, bass: 0, mid: 0, high: 0, rate: 2, voice: 0, singing: 0, bright: 0.5};

const FFT = 1024;
const GATE = 0.004; // rms below this counts as silence
const HOLD = 1.2; // gaps shorter than this (s) are still the same song
const WARM_UP = 5; // seconds of sound before a song's normal level is known
const NORMAL_DRIVE = 0.4; // where a song's usual level sits; 1 takes a section three spreads heavier than that
const MIN_SPREAD = 1.5; // dB; stops an evenly loud song from being stretched to fill the whole range

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

// One frequency band, normalised to its own recent peak and measured against its own average,
// so it reads "hitting harder than usual" even when the music is loud the whole time.
class Band {
	private peak = 1e-4;
	private avg = 0;
	private since = 1; // time since the last hit
	gap = 0.5; // usual time between hits (s)
	value = 0;
	constructor(private lo: number, private hi: number) {}

	update(mags: Float32Array, binHz: number, dt: number, loud: boolean) {
		const from = Math.max(1, Math.round(this.lo / binHz));
		const to = Math.min(mags.length, Math.max(from + 1, Math.round(this.hi / binHz)));
		let sum = 0;
		for (let i = from; i < to; i++) sum += mags[i] * mags[i];
		const level = Math.sqrt(sum / (to - from));
		this.peak = Math.max(level, this.peak * Math.exp(-dt / 8), 1e-4);
		const norm = loud ? level / this.peak : 0;
		this.avg += (norm - this.avg) * (1 - Math.exp(-dt / 1.5));
		const base = 0.8 * this.avg;
		const punch = clamp((1.4 * (norm - base)) / (1 - base + 1e-6));
		// a hit is the band jumping well above where the envelope has fallen to
		this.since += dt;
		if (punch > this.value + 0.3 && this.since > 0.07) {
			this.gap += (clamp(this.since, 0.08, 1) - this.gap) * 0.3;
			this.since = 0;
		}
		// the envelope has to be back down before the next hit lands, so fast music gets a fast release
		const release = clamp(2.5 / (0.55 * this.gap), 7, 40);
		this.value += (punch - this.value) * (1 - Math.exp(-dt * (punch > this.value ? 90 : release)));
	}

	fade(dt: number) {
		this.value *= Math.exp(-dt * 7);
	}
}

export class Analyzer {
	private analyser: AnalyserNode;
	private freq = new Float32Array(FFT / 2);
	private time = new Float32Array(FFT);
	private mags = new Float32Array(FFT / 2);

	private clock = 0;
	private lastSound = -10;
	private peak = 0.02;
	private energy = 0;
	private power = 0; // signal power averaged over the last second or so
	private lowPower = 0; // the same for the low end only
	private usual = 0; // the song's running average heaviness
	private spread = 0; // and how much it varies around that (variance)
	private warm = 0;
	private busy = 0; // how much is hitting across the bands
	private drive = 0;
	private bass = new Band(30, 180);
	private mid = new Band(180, 2500);
	private high = new Band(4000, 12000);
	private vocals: Vocals;

	/** Listens to `node` (the site's player); the sound itself goes out untouched, so the music isn't delayed. */
	constructor(ctx: AudioContext, node: AudioNode) {
		this.analyser = ctx.createAnalyser();
		this.analyser.fftSize = FFT;
		this.analyser.smoothingTimeConstant = 0;
		node.connect(this.analyser);
		this.vocals = new Vocals(ctx, node);
	}
	/** Call once per frame. */
	update(dt: number): AudioState {
		this.clock += dt;
		const a = this.analyser;
		if (a.context.state !== 'running') {
			this.energy *= Math.exp(-dt * 3);
			this.drive *= Math.exp(-dt * 2);
			this.warm = 0;
			this.vocals.fade(dt);
			this.bass.fade(dt);
			this.mid.fade(dt);
			this.high.fade(dt);
			return this.state(false);
		}
		a.getFloatFrequencyData(this.freq);
		a.getFloatTimeDomainData(this.time);
		const binHz = a.context.sampleRate / FFT;

		// ---------- loudness, normalised to the recent peak so quiet and loud sources dance alike ----------
		let sum = 0;
		for (let i = 0; i < this.time.length; i++) sum += this.time[i] * this.time[i];
		const rms = Math.sqrt(sum / this.time.length);
		const loud = rms > GATE;
		if (loud) this.lastSound = this.clock;
		const active = this.clock - this.lastSound < HOLD;
		this.peak = Math.max(rms, this.peak * Math.exp(-dt / 8), 0.01);
		const level = loud ? clamp(rms / this.peak) : 0;
		this.energy += (level - this.energy) * (1 - Math.exp(-dt * (level > this.energy ? 10 : 1.6)));

		// ---------- band energy ----------
		for (let i = 0; i < this.mags.length; i++) this.mags[i] = Number.isFinite(this.freq[i]) ? Math.pow(10, this.freq[i] / 20) : 0;
		this.bass.update(this.mags, binHz, dt, loud);
		this.mid.update(this.mags, binHz, dt, loud);
		this.high.update(this.mags, binHz, dt, loud);

		// ---------- drive: how heavy this moment is next to what the song usually is ----------
		// Loudness alone can't tell: modern tracks are equally loud start to finish. So loudness, bass weight and
		// how much is hitting are combined, and scored against their own running average. The song's normal level
		// lands in the lower middle; the top is only reached when it gets clearly heavier than that.
		this.power += (rms * rms - this.power) * (1 - Math.exp(-dt / 0.8));
		let low = 0;
		const lowTop = Math.max(2, Math.round(180 / binHz));
		for (let i = 1; i <= lowTop; i++) low += this.mags[i] * this.mags[i];
		this.lowPower += (low - this.lowPower) * (1 - Math.exp(-dt / 0.8));
		const hits = Math.max(this.bass.value, this.mid.value, this.high.value);
		this.busy += (hits - this.busy) * (1 - Math.exp(-dt / 1.5));
		const heavy = 10 * Math.log10(this.power + 1e-12) + 6 * Math.log10(this.lowPower + 1e-12) + 10 * this.busy;
		if (!active) this.warm = 0;
		else if (loud) this.warm += dt;
		let drive = 0;
		if (active && this.warm < WARM_UP) {
			// not enough heard yet to know what's normal for this song
			this.usual = heavy;
			this.spread = 0;
			drive = NORMAL_DRIVE;
		} else if (active) {
			const k = 1 - Math.exp(-dt / 25);
			this.spread += ((heavy - this.usual) ** 2 - this.spread) * k;
			this.usual += (heavy - this.usual) * k;
			const score = (heavy - this.usual) / Math.max(MIN_SPREAD, Math.sqrt(this.spread));
			drive = clamp(NORMAL_DRIVE + 0.2 * score);
		}
		this.drive += (drive - this.drive) * (1 - Math.exp(-dt * (drive > this.drive ? 4 : 1.5)));

		this.vocals.update(dt, loud);

		return this.state(active);
	}

	private state(active: boolean): AudioState {
		return {
			active,
			energy: this.energy,
			drive: this.drive,
			bass: this.bass.value,
			mid: this.mid.value,
			high: this.high.value,
			rate: 1 / this.bass.gap,
			voice: this.vocals.voice ?? 0,
			singing: this.vocals.gate,
			bright: this.vocals.bright ?? 0.5,
		};
	}
}
