// Hooks the cockroach's analysis onto the site's own <audio> element. The analysis listens to exactly the
// samples being played, so the dance can't drift from the music, and the music itself isn't delayed or touched.
//
// Two things would silence the player if done wrong, so both are checked before the element is rerouted:
// - the AudioContext must be running (it only starts running after the visitor has clicked something, e.g. play)
// - the element must be loaded with crossOrigin="anonymous", otherwise Web Audio gets silence for it
// Once rerouted, an element stays in Web Audio for good, which is why PlayerContext keeps crossOrigin on after that.

import {isIOS, isSafari} from 'react-device-detect';
import {Analyzer} from './analyzer';

let graph: {el: HTMLAudioElement; ctx: AudioContext; analyzer: Analyzer} | null = null;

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
	node.connect(ctx.destination);
	graph = {el, ctx, analyzer: new Analyzer(ctx, node)};
	return graph.analyzer;
}
