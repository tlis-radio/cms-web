// Picks the singing or speaking voice out of a full mix, as well as that can be done live without a model.
// Three things set a lead vocal apart from the rest of a song:
//   - it's mixed dead centre, so it's in left+right but cancels out of left-right
//   - it's sustained, so it survives when very short sounds (drum hits) are dropped
//   - it's harmonic, so its spectrum is a row of peaks rather than a wash of noise
// Other centred, sustained, harmonic sounds (a lead guitar or synth) still get through.

const FFT = 2048;
const KEEP = 0.15; // seconds a sound has to last to count: longer than a drum hit and its ring, shorter than a sung syllable
const SLOTS = 48; // frames remembered, enough for KEEP at 300 fps
const LOW = 400; // Hz, above the kick and the bass line's lower harmonics
const SPLIT = 1500; // Hz, between the lower and upper formants
const HIGH = 3400;
const SIDE_CUT = 2.5; // how hard stereo-wide sound is removed
const CLARITY = 0.6; // how periodic the centre has to be to count as one pitch (0..1)
const SUSTAIN = 0.12; // seconds a pitch has to hold before the mouth opens

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const magnitude = (db: number) => (Number.isFinite(db) ? Math.pow(10, db / 20) : 0);

export class Vocals {
	voice = 0; // 0..1 mouth openness
	bright = 0.5; // 0..1, how much of the voice sits in the upper formants (wide vs round mouth)
	private nodes: AudioNode[];
	private centre: AnalyserNode;
	private sides: AnalyserNode;
	private centreDb = new Float32Array(FFT / 2);
	private sidesDb = new Float32Array(FFT / 2);
	private history = Array.from({length: SLOTS}, () => new Float32Array(FFT / 2));
	private ages = new Float64Array(SLOTS).fill(Infinity); // seconds since each remembered frame
	private frame = 0;
	private wave = new Float32Array(FFT);
	private small = new Float32Array(FFT / 2);
	private pitch = 0; // Hz of the last steady pitch, 0 when none
	private steady = 0; // seconds the same pitch has held
	gate = 0; // 0..1, eased: is someone singing or talking right now
	clarity = 0;
	private floor = -90;
	private peak = -60;

	constructor(ctx: AudioContext, source: AudioNode) {
		// forced to stereo first: mono sources are spread to both channels, so they count as fully centred
		const stereo = ctx.createGain();
		stereo.channelCount = 2;
		stereo.channelCountMode = 'explicit';
		const split = ctx.createChannelSplitter(2);
		const sum = ctx.createGain();
		const diff = ctx.createGain();
		const flip = ctx.createGain();
		sum.gain.value = 0.5;
		diff.gain.value = 0.5;
		flip.gain.value = -1;
		this.centre = ctx.createAnalyser();
		this.sides = ctx.createAnalyser();
		for (const a of [this.centre, this.sides]) {
			a.fftSize = FFT;
			a.smoothingTimeConstant = 0;
		}
		source.connect(stereo);
		stereo.connect(split);
		split.connect(sum, 0);
		split.connect(sum, 1);
		split.connect(diff, 0);
		split.connect(flip, 1);
		flip.connect(diff);
		sum.connect(this.centre);
		diff.connect(this.sides);
		this.nodes = [stereo, split, sum, diff, flip];
	}

	dispose() {
		this.nodes.forEach((n) => n.disconnect());
	}

	fade(dt: number) {
		this.voice *= Math.exp(-dt * 14);
	}

	update(dt: number, loud: boolean) {
		this.centre.getFloatFrequencyData(this.centreDb);
		this.sides.getFloatFrequencyData(this.sidesDb);
		const binHz = this.centre.context.sampleRate / FFT;
		const from = Math.round(LOW / binHz);
		const split = Math.round(SPLIT / binHz);
		const to = Math.min(FFT / 2, Math.round(HIGH / binHz));

		// what's in the centre this frame
		// counted in time, not frames, so a fast screen doesn't let drum hits through
		for (let s = 0; s < SLOTS; s++) this.ages[s] += dt;
		const slot = this.frame++ % SLOTS;
		this.ages[slot] = 0;
		const now = this.history[slot];
		for (let i = from; i < to; i++) now[i] = Math.max(0, magnitude(this.centreDb[i]) - SIDE_CUT * magnitude(this.sidesDb[i]));

		// what has stayed there for the last few frames
		let lo = 0;
		let hi = 0;
		let logs = 0;
		for (let i = from; i < to; i++) {
			let held = now[i];
			for (let s = 0; s < SLOTS; s++) if (this.ages[s] <= KEEP) held = Math.min(held, this.history[s][i]);
			const power = held * held;
			logs += Math.log(power + 1e-14);
			if (i < split) lo += power;
			else hi += power;
		}
		const n = to - from;
		const total = lo + hi;
		// flat spectrum = noise, peaky spectrum = a pitched voice
		const flatness = Math.exp(logs / n) / (total / n + 1e-14);
		const tonal = clamp((0.25 - flatness) / 0.15);

		// level between its own recent floor and peak. The floor catches up within a second or two, so backing
		// instruments in the centre become the floor and the mouth follows syllables rather than staying open.
		const db = 10 * Math.log10(total + 1e-12);
		this.floor += (db - this.floor) * Math.min(1, dt * (db < this.floor ? 8 : 0.7));
		this.peak += (db - this.peak) * Math.min(1, dt * (db > this.peak ? 12 : 0.35));
		const range = Math.max(9, this.peak - this.floor);
		this.voiced(dt);
		const open = loud ? this.gate * tonal * clamp((db - this.floor - 0.4 * range) / (0.5 * range)) : 0;
		this.voice += (open - this.voice) * (1 - Math.exp(-dt * (open > this.voice ? 32 : 14)));
		const ratio = hi / (lo + 1e-12);
		this.bright += (clamp(0.75 + 0.25 * Math.log10(ratio + 1e-6)) - this.bright) * (1 - Math.exp(-dt * 12));
	}

	// A voice holds one pitch for a whole syllable; a drum, even a tuned tom, doesn't: its pitch is unclear or gone
	// in well under a tenth of a second. So the mouth only opens while a clear pitch in the voice's range has held
	// steady for SUSTAIN. Pitch is found with a normalised autocorrelation (McLeod's NSDF) on the centre channel,
	// pre-emphasised so the bass line doesn't dominate, at half the sample rate to keep it cheap.
	private voiced(dt: number) {
		this.centre.getFloatTimeDomainData(this.wave);
		const x = this.small;
		const n = x.length;
		let prev = 0;
		for (let i = 0; i < n; i++) {
			const s = (this.wave[2 * i] + this.wave[2 * i + 1]) / 2;
			x[i] = s - 0.95 * prev;
			prev = s;
		}
		const rate = this.centre.context.sampleRate / 2;
		const minLag = Math.floor(rate / 900);
		const maxLag = Math.min(n >> 1, Math.ceil(rate / 85));
		let best = 0;
		let bestLag = 0;
		let wentNegative = false;
		for (let lag = minLag; lag <= maxLag; lag++) {
			let ac = 0;
			let m = 0;
			for (let j = 0; j + lag < n; j++) {
				ac += x[j] * x[j + lag];
				m += x[j] * x[j] + x[j + lag] * x[j + lag];
			}
			const nsdf = m > 0 ? (2 * ac) / m : 0;
			if (nsdf < 0) wentNegative = true;
			if (wentNegative && nsdf > best) {
				best = nsdf;
				bestLag = lag;
			}
		}
		this.clarity = best;
		const hz = bestLag ? rate / bestLag : 0;
		const same = this.pitch > 0 && hz > 0 && Math.abs(Math.log2(hz / this.pitch)) < 0.1; // within ~a semitone
		if (best > CLARITY && hz > 0) {
			this.steady = same ? this.steady + dt : 0;
			this.pitch = hz;
		} else {
			this.steady = 0;
			this.pitch = 0;
		}
		const on = this.steady >= SUSTAIN ? 1 : 0;
		this.gate += (on - this.gate) * (1 - Math.exp(-dt * (on > this.gate ? 25 : 10)));
	}
}