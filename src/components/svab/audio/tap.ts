// Hooks the cockroach's analysis onto the site's own <audio> element. The analysis listens to exactly the
// samples being played, so the dance can't drift from the music. The sound isn't changed, only held back by DELAY.
//
// Two things would silence the player if done wrong, so both are checked before the element is rerouted:
// - the AudioContext must be running (it only starts running after the visitor has clicked something, e.g. play)
// - the element must be loaded with crossOrigin="anonymous", otherwise Web Audio gets silence for it
// Once rerouted, an element stays in Web Audio for good, which is why PlayerContext keeps crossOrigin on after that.

import {isIOS, isSafari} from 'react-device-detect';
import {Analyzer} from './analyzer';
import {DELAY, Speech} from './speech';

const DELAY_RAMP = 20; // seconds over which DELAY comes in: slow enough that nobody hears it, a jump would be a gap

let graph: {el: HTMLAudioElement; ctx: AudioContext; analyzer: Analyzer; node: AudioNode; heard: DelayNode; speech: Speech | null} | null = null;

/** Whether the player has been rerouted through Web Audio (it then needs crossOrigin on every source). */
export const isTapped = () => graph !== null;

/** Safari has a history of going silent on live streams through Web Audio, so the cockroach sits it out there. */
export const canTap = () => typeof window !== 'undefined' && !isSafari && !isIOS && typeof AudioContext !== 'undefined';

export function tapPlayer(el: HTMLAudioElement | null): Analyzer | null {
	if (!el) return null;
	if (graph) return graph.el === el ? graph.analyzer : null;
	if (!canTap() || el.crossOrigin !== 'anonymous') return null;
	const ctx = new AudioContext({latencyHint: 'interactive'});
	if (ctx.state !== 'running') {
		void ctx.close();
		return null;
	}
	const node = ctx.createMediaElementSource(el);
	// the dance listens to the sound as it is heard, the lipsync gets it before the delay
	const heard = ctx.createDelay(1);
	heard.delayTime.setValueAtTime(0, ctx.currentTime);
	heard.delayTime.linearRampToValueAtTime(DELAY, ctx.currentTime + DELAY_RAMP);
	node.connect(heard);
	heard.connect(ctx.destination);
	graph = {el, ctx, analyzer: new Analyzer(ctx, heard), node, heard, speech: null};
	return graph.analyzer;
}

/** The lipsync of an already tapped player; loads it on first use. */
export function tapSpeech(): Speech | null {
	if (!graph) return null;
	return (graph.speech ??= new Speech(graph.ctx, graph.node, graph.el, graph.heard));
}
