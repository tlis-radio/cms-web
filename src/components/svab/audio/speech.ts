// Turns speech into mouth shapes, for when he is the moderator instead of a dancer.
// HeadAudio (MIT, public/svab/headaudio) runs in an audio worklet and says which mouth shape each 32 ms of sound looks
// like. It tells speech from silence but not from music, so a second, tiny network (public/svab/speech-music) says
// whether someone is talking at all; for songs and jingles his mouth stays shut.
//
// That verdict comes about a quarter of a second after the sound. So the sound is held back by DELAY (./tap) and the
// mouth shapes wait here for as long, which leaves the mouth, the verdict and what is heard at the same moment.

export const DELAY = 0.28; // seconds
const SHAPE_LAG = 0.04; // seconds the mouth shapes themselves come late
const TALKS = 0.6; // chance of speech that opens the gate
const STOPS = 0.4; // and that closes it again
const DANCE_AFTER = 1.2; // seconds of music before he starts dancing, so a short jingle or a pause doesn't set him off

export type Talk = {
	open: number; // 0 closed .. 1 the full drawn mouth
	width: number; // 0..1, narrow for O and U
	level: number; // 0..1 how loud the voice is next to its recent peak
	song: boolean; // music is on and nobody is talking: time to dance
};

const BASE = '/svab/headaudio';
const GATE = '/svab/speech-music';
const EASE = 40; // per second; higher follows faster but jitters
const CLOSED: [number, number] = [0.1, 1];

// [open, width] in HeadAudio's order: aa E I O U PP SS TH DD FF kk nn RR CH sil
const SHAPES: [number, number][] = [
	[1, 1], [0.7, 1], [0.45, 1], [0.8, 0.7], [0.5, 0.55],
	[0.08, 0.9], [0.25, 1], [0.35, 0.95], [0.4, 0.95], [0.18, 0.95],
	[0.45, 0.95], [0.35, 0.95], [0.4, 0.8], [0.35, 0.7], CLOSED,
];
const SILENCE = SHAPES.length - 1;

// Normal speech only reaches about a third of the raw opening, so it's stretched over the whole mouth: an S curve that
// keeps pauses shut and opens fully on loud vowels.
const MIDDLE = 0.32;
const STEEP = 14;
const stretch = (x: number) => 1 / (1 + Math.exp(-STEEP * (x - MIDDLE)));

type HeadAudioNode = AudioWorkletNode & {
	loadModel(url: string): Promise<void>;
	onviseme: ((e: {viseme: number | null}) => void) | null;
	onended: (() => void) | null;
};

export class Speech {
	private talk: Talk = {open: CLOSED[0], width: CLOSED[1], level: 0, song: false};
	private viseme = SILENCE;
	private volume: GainNode;
	private meter: AnalyserNode;
	private wave = new Float32Array(1024);
	private peak = 0.05;
	private talks = false;
	private heardGate = false; // the first verdict has come
	private music = 0; // seconds of sound without anyone talking
	private queue: {at: number; open: number; width: number; level: number}[] = []; // shapes waiting for their sound

	constructor(private ctx: AudioContext, source: AudioNode, private el: HTMLAudioElement, private delay: DelayNode) {
		// the element's volume is already in the sound; undone here so a quiet player doesn't close his mouth
		this.volume = ctx.createGain();
		this.meter = ctx.createAnalyser();
		this.meter.fftSize = this.wave.length;
		source.connect(this.volume);
		this.volume.connect(this.meter);
		this.load(ctx).catch((err) => console.warn('Lipsync did not load:', err));
	}

	private async load(ctx: AudioContext) {
		// loaded as plain files, only once someone hears speech: the library can't run on the server
		const [{HeadAudio}, model] = await Promise.all([
			import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${BASE}/headaudio.min.mjs`),
			fetch(`${GATE}/model.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`model.bin: ${r.status}`)))),
			ctx.audioWorklet.addModule(`${BASE}/headworklet.min.mjs`),
			ctx.audioWorklet.addModule(`${GATE}/worklet.js`),
		]);
		const node: HeadAudioNode = new HeadAudio(ctx, {processorOptions: {visemeEventsEnabled: true}});
		await node.loadModel(`${BASE}/model-en-mixed.bin`);
		node.onviseme = ({viseme}) => {
			this.viseme = viseme ?? SILENCE;
		};
		node.onended = () => {
			this.viseme = SILENCE;
		};
		this.volume.connect(node);
		const gate = new AudioWorkletNode(ctx, 'speech-gate', {
			numberOfOutputs: 0,
			channelCount: 1,
			channelCountMode: 'explicit',
			processorOptions: {model},
		});
		gate.port.onmessage = ({data}: MessageEvent<number>) => {
			this.heardGate = true;
			this.talks = data > (this.talks ? STOPS : TALKS);
		};
		this.volume.connect(gate);
	}

	/** Call once per frame. */
	update(dt: number): Talk {
		this.volume.gain.value = 1 / Math.max(0.02, this.el.volume);
		this.meter.getFloatTimeDomainData(this.wave);
		let sum = 0;
		for (const s of this.wave) sum += s * s;
		const rms = Math.sqrt(sum / this.wave.length);
		this.peak = Math.max(rms, this.peak * Math.exp(-dt / 6), 0.01);
		const level = Math.min(1, rms / this.peak);

		// the shape says how the mouth looks, the loudness how far it really opens
		const [open, width] = SHAPES[this.viseme];
		const now = this.ctx.currentTime;
		const due = now - Math.max(0, this.delay.delayTime.value - SHAPE_LAG); // the sound being heard right now
		this.queue.push({at: now, open: stretch(open * Math.min(1, 0.25 + 1.3 * level)), width, level});
		while (this.queue.length > 1 && this.queue[1].at <= due) this.queue.shift();
		const heard = this.queue[0];
		if (this.talks || !this.heardGate) this.music = 0;
		else if (rms > 0.004) this.music += dt;
		this.talk.song = this.music > DANCE_AFTER;
		// shut while nobody talks, the drawn smile while he dances
		const target = this.talks && heard.at <= due ? heard : {open: this.talk.song ? 1 : 0, width: 1, level: 0};
		const k = 1 - Math.exp(-dt * EASE);
		this.talk.open += (target.open - this.talk.open) * k;
		this.talk.width += (target.width - this.talk.width) * k;
		this.talk.level += (target.level - this.talk.level) * (1 - Math.exp(-dt * 8));
		return this.talk;
	}
}
