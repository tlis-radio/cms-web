// Tells speech from music (sung vocals and jingles count as music), live, in an audio worklet.
// Every 20 ms the sound becomes 40 mel bands, which go through a tiny recurrent network (GRU) trained on the TLIS
// archive. It posts the chance (0..1) that someone is talking. The training used this same file for its mel bands,
// so they must not change without training again.

export const BANDS = 40;
const FFT = 2048;
const HOP = 0.02; // seconds
const LOW = 60; // Hz
const HIGH = 8000;

const mel = (hz) => 2595 * Math.log10(1 + hz / 700);
const hz = (m) => 700 * (10 ** (m / 2595) - 1);

/** Feeds on samples, calls `onFrame(bands)` with the power in each mel band every HOP seconds. */
export class MelFrames {
	constructor(rate, onFrame) {
		this.onFrame = onFrame;
		this.hop = Math.round(rate * HOP);
		this.ring = new Float32Array(FFT);
		this.at = 0;
		this.left = this.hop;
		this.re = new Float64Array(FFT);
		this.im = new Float64Array(FFT);
		this.out = new Float32Array(BANDS);
		this.win = Float64Array.from({length: FFT}, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT));
		this.norm = 1 / (FFT / 2) ** 2;
		this.cos = Float64Array.from({length: FFT / 2}, (_, i) => Math.cos((2 * Math.PI * i) / FFT));
		this.sin = Float64Array.from({length: FFT / 2}, (_, i) => -Math.sin((2 * Math.PI * i) / FFT));
		const edges = Array.from({length: BANDS + 2}, (_, i) => hz(mel(LOW) + ((mel(HIGH) - mel(LOW)) * i) / (BANDS + 1)));
		// triangles, each weighing to 1; the narrow low bands always get at least the nearest bin
		this.bands = Array.from({length: BANDS}, (_, b) => {
			const [a, c, e] = [edges[b], edges[b + 1], edges[b + 2]];
			const w = [];
			for (let i = 1; i < FFT / 2; i++) {
				const f = (i * rate) / FFT;
				const v = f <= a || f >= e ? 0 : f < c ? (f - a) / (c - a) : (e - f) / (e - c);
				if (v > 0) w.push([i, v]);
			}
			if (!w.length) w.push([Math.max(1, Math.round((c * FFT) / rate)), 1]);
			const sum = w.reduce((s, x) => s + x[1], 0);
			return w.map(([i, v]) => [i, v / sum]);
		});
	}

	push(samples) {
		for (let i = 0; i < samples.length; i++) {
			this.ring[this.at] = samples[i];
			this.at = (this.at + 1) % FFT;
			if (--this.left === 0) {
				this.left = this.hop;
				this.frame();
			}
		}
	}

	frame() {
		const {re, im, cos, sin} = this;
		for (let i = 0, j = 0; i < FFT; i++) {
			re[j] = this.ring[(this.at + i) % FFT] * this.win[i];
			im[j] = 0;
			let bit = FFT >> 1;
			for (; j & bit; bit >>= 1) j ^= bit;
			j ^= bit;
		}
		for (let len = 2; len <= FFT; len <<= 1) {
			const half = len >> 1;
			const step = FFT / len;
			for (let i = 0; i < FFT; i += len) {
				for (let k = 0; k < half; k++) {
					const c = cos[k * step], s = sin[k * step];
					const p = i + k, q = p + half;
					const x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c;
					re[q] = re[p] - x;
					im[q] = im[p] - y;
					re[p] += x;
					im[p] += y;
				}
			}
		}
		for (let b = 0; b < BANDS; b++) {
			let sum = 0;
			for (const [i, w] of this.bands[b]) sum += w * (re[i] * re[i] + im[i] * im[i]);
			this.out[b] = sum * this.norm;
		}
		this.onFrame(this.out);
	}
}

const HIDDEN = 48;
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

/** The network. `model` is model.bin: float32 numbers, then the two big matrices as int8 with one scale per row. */
export class SpeechGate {
	constructor(model) {
		let at = 0;
		const floats = (n) => new Float32Array(model.slice(at, (at += n * 4)));
		const bytes = (n) => new Int8Array(model.slice(at, (at += n)));
		const G = 3 * HIDDEN;
		this.mean = floats(BANDS);
		this.std = floats(BANDS);
		this.bi = floats(G);
		this.bh = floats(G);
		this.ow = floats(HIDDEN);
		this.ob = floats(1)[0];
		const si = floats(G);
		const sh = floats(G);
		this.wi = Float32Array.from(bytes(G * BANDS), (v, i) => v * si[Math.floor(i / BANDS)]);
		this.wh = Float32Array.from(bytes(G * HIDDEN), (v, i) => v * sh[Math.floor(i / HIDDEN)]);
		this.h = new Float32Array(HIDDEN);
		this.x = new Float32Array(BANDS);
		this.gi = new Float32Array(G);
		this.gh = new Float32Array(G);
	}

	/** One frame of mel power in, the chance that someone is talking out. */
	step(power) {
		const {h, x, gi, gh, wi, wh} = this;
		for (let i = 0; i < BANDS; i++) x[i] = (Math.log(power[i] + 1e-9) - this.mean[i]) / this.std[i];
		for (let g = 0; g < 3 * HIDDEN; g++) {
			let a = this.bi[g];
			let b = this.bh[g];
			for (let i = 0; i < BANDS; i++) a += wi[g * BANDS + i] * x[i];
			for (let i = 0; i < HIDDEN; i++) b += wh[g * HIDDEN + i] * h[i];
			gi[g] = a;
			gh[g] = b;
		}
		let out = this.ob;
		for (let i = 0; i < HIDDEN; i++) {
			const reset = sigmoid(gi[i] + gh[i]);
			const keep = sigmoid(gi[HIDDEN + i] + gh[HIDDEN + i]);
			const fresh = Math.tanh(gi[2 * HIDDEN + i] + reset * gh[2 * HIDDEN + i]);
			h[i] = (1 - keep) * fresh + keep * h[i];
			out += this.ow[i] * h[i];
		}
		return sigmoid(out);
	}
}

if (typeof registerProcessor === 'function') {
	registerProcessor('speech-gate', class extends AudioWorkletProcessor {
		constructor({processorOptions}) {
			super();
			const gate = new SpeechGate(processorOptions.model);
			this.frames = new MelFrames(sampleRate, (power) => this.port.postMessage(gate.step(power)));
		}
		process([input]) {
			if (input[0]) this.frames.push(input[0]);
			return true;
		}
	});
}
