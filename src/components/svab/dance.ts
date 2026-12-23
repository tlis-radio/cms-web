import {SILENT, type AudioState} from './audio/analyzer';
import type {Talk} from './audio/speech';
import {Pose, REST} from './character/Character';

export type DanceSettings = {intensity: number; lipSync: boolean};
export const DEFAULT_DANCE: DanceSettings = {intensity: 1, lipSync: true};

// Side-stepping: two steps out to the right and back, then the same to the left.
// Each entry is which foot moves and where it lands (in strides from home); the leading foot goes first.
const STEPS: ['l' | 'r', number][] = [['r', 1], ['l', 1], ['l', 0], ['r', 0], ['l', -1], ['r', -1], ['r', 0], ['l', 0]];
const STRIDE = 46;
const STEP_TIME = 0.4; // seconds a foot is in the air

/** Turns the analysed audio into a pose, frame by frame. */
export class Dancer {
	private pose: Pose = {...REST};
	private t = 0;
	private amp = 0;
	private sway = 0; // side-to-side phase; runs faster the more energy there is
	private lift = 0; // slow energy, for how high the arms are carried
	private antL = {a: 0, v: 0};
	private antR = {a: 0, v: 0};
	private headWas = {x: 0, y: 0, tilt: 0};
	private feet = {l: 0, r: 0};
	private step: {foot: 'l' | 'r'; from: number; to: number; u: number} | null = null;
	private stepCount = 0;
	private stepWait = 0;
	private bassWas = 0;
	private nextBlink = 2;
	private blinkT = -1;

	/** With `talk` he is the moderator: he stands still and speaks, and dances only to the songs, without singing along. */
	update(music: AudioState, dt: number, settings: DanceSettings, talk?: Talk | null): Pose {
		const audio = talk && !talk.song ? SILENT : music;
		this.t += dt;
		const t = this.t;
		// how big the moves are: small in the quiet parts of the song, full size in its most intense parts
		const want = audio.active ? Math.min(2, (0.15 + 1.25 * Math.pow(audio.drive, 1.3)) * settings.intensity) : 0;
		this.amp += (want - this.amp) * (1 - Math.exp(-dt * (want > this.amp ? 6 : 2)));
		const A = this.amp;
		const {bass, mid, high} = audio;

		// fast music sways faster, so the lean still changes side every hit or two
		this.sway += dt * (2 + 5 * audio.drive + 3 * mid) * Math.min(2.4, Math.max(1, audio.rate / 2.2));
		const c = Math.sin(this.sway);
		this.lift += (audio.drive - this.lift) * (1 - Math.exp(-dt * 2.5));
		const up = Math.max(0, this.lift - 0.6) / 0.4; // arms only go up when the music is really going

		const p: Pose = {...REST};
		// the body only moves a little over the fixed legs: a small dip on the bass and a shift with the sway;
		// breathing takes over when it's quiet
		p.bodyY = A * 9 * bass + (1 - Math.min(1, A)) * 2 * Math.sin(t * 2);
		p.bodyX = A * 7 * c * (0.65 + 0.6 * mid);
		this.walk(audio, dt, p);
		p.squash = 1 - 0.04 * A * bass;
		p.tilt = A * 3.5 * c * (0.65 + 0.6 * mid);
		// the head leads the dance: it nods hardest and rocks further than the body
		p.headY = A * 34 * bass;
		p.headX = A * 18 * c * (0.65 + 0.6 * mid);
		p.headTilt = A * 14 * c * (0.65 + 0.6 * mid);
		p.brow = -10 * A * bass;
		// arms swing with the sway, jump on the bass and rise with the overall energy
		p.armL = A * (10 * c + 12 * bass + 70 * up);
		p.armR = A * (10 * c - 12 * bass - 70 * up);
		// wings shiver with the highs
		p.wingL = A * (3 + 16 * high + 5 * bass);
		p.wingR = -p.wingL;

		if (talk && !talk.song) {
			// the small movements of someone talking
			p.headTilt = 2.5 * Math.sin(t * 0.9) * (0.4 + talk.level);
			p.headY = 5 * talk.level;
			p.brow = -5 * talk.level;
		}

		// ease into each target so nothing snaps
		const k = 1 - Math.exp(-dt * 60);
		const out = this.pose;
		for (const key of Object.keys(p) as (keyof Pose)[]) out[key] += (p[key] - out[key]) * k;

		// antennae have momentum: they're thrown by how the head just moved, so they trail behind it,
		// swing through and settle a moment after the head does
		const was = this.headWas;
		const turn = out.headTilt - was.tilt + (out.headX - was.x) * 0.35;
		const drop = out.headY - was.y;
		this.headWas = {x: out.headX, y: out.headY, tilt: out.headTilt};
		const idle = 2 * Math.sin(t * 1.3);
		out.antennaL = this.spring(this.antL, idle, -1.2 * turn + 0.6 * drop, dt);
		out.antennaR = this.spring(this.antR, -idle, -1.2 * turn - 0.6 * drop, dt);

		// mouth: the drawn smile always, except while someone sings: then it closes between syllables and opens back up
		// to the smile on each one. Never wider or taller than the drawing.
		const sing = settings.lipSync && audio.active ? audio.singing : 0;
		out.mouth = 1 - 0.6 * sing * (1 - audio.voice);
		out.mouthW = 1;
		if (talk) {
			out.mouth = talk.open;
			out.mouthW = talk.width;
		}

		// blink now and then
		if (this.blinkT < 0 && t > this.nextBlink) this.blinkT = 0;
		if (this.blinkT >= 0) {
			this.blinkT += dt;
			out.blink = Math.sin(Math.PI * Math.min(1, this.blinkT / 0.16));
			if (this.blinkT > 0.16) {
				this.blinkT = -1;
				this.nextBlink = t + 2 + Math.random() * 3.5;
			}
		} else out.blink = 0;

		return out;
	}

	// Slow side steps. A step waits for a bass hit to start on, and the trailing foot follows straight after the leading one.
	private walk(audio: AudioState, dt: number, p: Pose) {
		const hit = audio.bass > 0.5 && this.bassWas <= 0.5;
		this.bassWas = audio.bass;
		let lift = 0;
		if (this.step) {
			const s = this.step;
			s.u = Math.min(1, s.u + dt / STEP_TIME);
			const e = s.u * s.u * (3 - 2 * s.u);
			this.feet[s.foot] = s.from + (s.to - s.from) * e;
			lift = 30 * Math.sin(Math.PI * s.u);
			if (s.u >= 1) {
				this.step = null;
				this.stepWait = 0;
			}
		} else {
			this.stepWait += dt * (0.45 + 0.9 * audio.drive);
			const following = this.stepCount % 2 === 1;
			const home = this.feet.l === 0 && this.feet.r === 0;
			// in silence he finishes walking back to the middle and stays there
			const go = following
				? this.stepWait >= 0.1
				: audio.active
					? this.stepWait >= 1 && (hit || this.stepWait >= 1.5)
					: !home && this.stepWait >= 0.5;
			if (go) {
				const [foot, where] = STEPS[this.stepCount++ % STEPS.length];
				this.step = {foot, from: this.feet[foot], to: where * STRIDE, u: 0};
			}
		}
		p.footLX = this.feet.l;
		p.footRX = this.feet.r;
		p.footLY = this.step?.foot === 'l' ? lift : 0;
		p.footRY = this.step?.foot === 'r' ? lift : 0;
		// the body rides between the feet
		p.bodyX += (this.feet.l + this.feet.r) / 2;
	}

	/** `push` is an instant change of angle from the head moving under the antenna. */
	private spring(s: {a: number; v: number}, target: number, push: number, dt: number) {
		s.a = Math.max(-40, Math.min(40, s.a + push));
		// small fixed steps keep it stable when a frame is long
		for (let left = Math.min(dt, 0.1); left > 0; left -= 0.008) {
			const h = Math.min(0.008, left);
			s.v += (110 * (target - s.a) - 6 * s.v) * h;
			s.a += s.v * h;
		}
		return s.a;
	}
}
