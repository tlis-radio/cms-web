// Picks the singing or speaking voice out of a full mix, as well as that can be done live without a model.
// Three things set a lead vocal apart from the rest of a song:
//   - it's mixed dead centre, so it's in left+right but cancels out of left-right
//   - it's sustained, so it survives when very short sounds (drum hits) are dropped
//   - it's harmonic, so its spectrum is a row of peaks rather than a wash of noise
// Other centred, sustained, harmonic sounds (a lead guitar or synth) still get through.

const FFT = 2048;
const KEEP = 3; // frames a sound has to last to count (about 50 ms)
const LOW = 250; // Hz, above the kick and bass
const SPLIT = 1500; // Hz, between the lower and upper formants
const HIGH = 3400;
const SIDE_CUT = 1.5; // how hard stereo-wide sound is removed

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
	private history = Array.from({length: KEEP}, () => new Float32Array(FFT / 2));
	private frame = 0;
	private floor = -90;
	private peak = -60;
	private slow = -60; // the voice's level over the last few syllables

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
		const now = this.history[this.frame++ % KEEP];
		for (let i = from; i < to; i++) now[i] = Math.max(0, magnitude(this.centreDb[i]) - SIDE_CUT * magnitude(this.sidesDb[i]));

		// what has stayed there for the last few frames
		let lo = 0;
		let hi = 0;
		let logs = 0;
		for (let i = from; i < to; i++) {
			let held = now[i];
			for (const past of this.history) held = Math.min(held, past[i]);
			const power = held * held;
			logs += Math.log(power + 1e-14);
			if (i < split) lo += power;
			else hi += power;
		}
		const n = to - from;
		const total = lo + hi;
		// flat spectrum = noise, peaky spectrum = a pitched voice
		const flatness = Math.exp(logs / n) / (total / n + 1e-14);
		const tonal = clamp((0.4 - flatness) / 0.25);

		// Radio is compressed hard, so a voice sits at almost the same level the whole time: measuring it against a
		// floor that catches up (the old way) left the mouth shut after a second. Instead the mouth opens by how much
		// voice there is above the slow floor (backing instruments end up there), and each syllable is a bump above
		// the voice's own level over the last ~0.3 s, which pushes it wider on the beat of the words.
		const db = 10 * Math.log10(total + 1e-12);
		this.floor += (db - this.floor) * Math.min(1, dt * (db < this.floor ? 8 : 0.03));
		this.peak += (db - this.peak) * Math.min(1, dt * (db > this.peak ? 12 : 0.35));
		this.floor = Math.max(this.floor, this.peak - 24); // silence before the song mustn't leave it far below
		this.slow += (db - this.slow) * Math.min(1, dt * 3.5);
		const range = Math.max(9, this.peak - this.floor);
		const present = clamp((db - this.floor - 0.15 * range) / (0.35 * range));
		const syllable = clamp(0.45 + (db - this.slow) / 6);
		const open = loud ? tonal * present * syllable : 0;
		this.voice += (open - this.voice) * (1 - Math.exp(-dt * (open > this.voice ? 32 : 14)));
		const ratio = hi / (lo + 1e-12);
		this.bright += (clamp(0.75 + 0.25 * Math.log10(ratio + 1e-6)) - this.bright) * (1 - Math.exp(-dt * 12));
	}
}
