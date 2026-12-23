"use client";

// Easter egg: while the live stream plays music, the TLIS cockroach stands on the screen and dances to it.
// During a show, and for archive episodes, he is the moderator: he stands and moves his mouth to the speech, and dances
// to the songs in between.
// He doesn't leave on his own while something plays.
// Clicking him sends him away for five minutes, so he never stands in the way of reading.

import React, {useEffect, useReducer, useRef, useState} from "react";
import {usePlayer} from "@/context/PlayerContext";
import {canTap, tapPlayer, tapSpeech} from "./audio/tap";
import {SILENT} from "./audio/analyzer";
import {Character, GROUND_Y, type Pose} from "./character/Character";
import {Dancer, DEFAULT_DANCE} from "./dance";

const AWAY = 5 * 60_000; // ms he stays away after a click
const CHECK_EVERY = 5_000; // ms between checks whether he may come
const SLIDE = 700; // ms to walk in or out

let backAt = 0; // clicked away until this time; pausing the stream doesn't shorten it

const VIEWBOX = `-150 -110 1098 ${GROUND_Y + 110 + 40}`;

export default function Svab() {
  const {isPlaying, mode, audioRef, streamMusic} = usePlayer();
  const talking = mode === "archive" || streamMusic === false;
  const welcome = isPlaying && (mode === "archive" || streamMusic !== null);
  const [here, setHere] = useState(false); // mounted
  const [shown, setShown] = useState(false); // slid in

  useEffect(() => {
    if (!welcome || !canTap()) return;
    let frame = 0;
    // does nothing when he is already here
    const come = () => {
      if (Date.now() < backAt || !tapPlayer(audioRef.current)) return;
      setHere(true);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setShown(true));
      });
    };
    come();
    const timer = window.setInterval(come, CHECK_EVERY);
    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(frame);
      setShown(false);
    };
  }, [welcome, audioRef]);

  const shoo = () => {
    backAt = Date.now() + AWAY;
    setShown(false);
  };

  if (!here) return null;
  return (
    <div
      aria-hidden
      onClick={shoo}
      // gone for good once he has walked off
      onTransitionEnd={() => !shown && setHere(false)}
      className="fixed z-30 pointer-events-none cursor-pointer select-none left-[2vw] bottom-[62px] sm:bottom-[68px] w-[clamp(110px,22vw,280px)] aspect-[1098/1062]"
      style={{
        transform: shown ? "translateY(0)" : "translateY(calc(100% + 100px))",
        transition: `transform ${SLIDE}ms cubic-bezier(.2,.9,.3,1.15)`,
      }}
    >
      <Dancing audio={audioRef.current} talking={talking} />
    </div>
  );
}

/** Reads the audio and redraws him once per frame; the moves come from ./dance, the analysis from ./audio. */
const Dancing: React.FC<{audio: HTMLAudioElement | null; talking: boolean}> = ({audio, talking}) => {
  const [, tick] = useReducer((x: number) => x + 1, 0);
  // created once: an update() inside useRef(...) would run on every render and reset the mouth to silence
  const [dancer] = useState(() => new Dancer());
  const pose = useRef<Pose | null>(null);
  const current = (pose.current ??= dancer.update(SILENT, 0, DEFAULT_DANCE));

  useEffect(() => {
    const analyzer = tapPlayer(audio);
    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const state = analyzer ? analyzer.update(dt) : SILENT;
      pose.current = dancer.update(state, dt, DEFAULT_DANCE, talking ? tapSpeech()?.update(dt) : null);
      tick();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [audio, talking]);

  return (
    <svg className="w-full h-full overflow-visible" viewBox={VIEWBOX} preserveAspectRatio="xMidYMax meet">
      {/* only his own shape takes clicks; the empty box around him lets them through to the page */}
      <g style={{pointerEvents: "visiblePainted"}}>
        <Character pose={current} />
      </g>
    </svg>
  );
};
