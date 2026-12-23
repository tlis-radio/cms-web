"use client";

// Easter egg: after five minutes of listening to the live stream the TLIS cockroach comes onto the screen.
// To the music rotation he dances. While the studio or an episode is on the stream he is the moderator: he stands and
// moves his mouth to the speech, and dances to the songs in between. In the archive he never comes.
// He doesn't leave on his own; clicking him sends him away for another five minutes of listening.
// Typing "tlis" while the stream plays calls him right away.

import React, {useEffect, useReducer, useRef, useState} from "react";
import {usePathname} from "next/navigation";
import {usePlayer} from "@/context/PlayerContext";
import {canTap, tapPlayer, tapSpeech} from "./audio/tap";
import {SILENT} from "./audio/analyzer";
import {Character, GROUND_Y, type Pose} from "./character/Character";
import {Dancer, DEFAULT_DANCE} from "./dance";

const LISTEN = 5 * 60_000; // ms of listening before he comes, and again after a click
const CHECK_EVERY = 5_000; // ms between checks whether he may come
const SLIDE = 700; // ms to walk in or out
const CALL = "tlis"; // typed anywhere but in a text field

let listened = 0; // ms of the stream heard since the start or the last click; pauses don't count and don't reset it

const VIEWBOX = `-150 -110 1098 ${GROUND_Y + 110 + 40}`;

export default function Svab() {
  const {isPlaying, mode, audioRef, streamMusic} = usePlayer();
  const testing = !!usePathname()?.endsWith("/svab-test"); // the test page plays archive episodes, without the wait
  const talking = mode === "archive" || streamMusic === false;
  const welcome = isPlaying && (mode === "archive" ? testing : streamMusic !== null);
  const [here, setHere] = useState(false); // mounted
  const [shown, setShown] = useState(false); // slid in
  const comeRef = useRef<(() => void) | null>(null); // set while he is welcome

  useEffect(() => {
    if (!welcome || !canTap()) return;
    let frame = 0;
    let last = Date.now();
    const due = () => testing || listened >= LISTEN;
    // does nothing when he is already here
    const come = () => {
      const now = Date.now();
      listened += now - last;
      last = now;
      if (!due() || !tapPlayer(audioRef.current)) return;
      setHere(true);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // asked again: he may have been clicked away in the meantime
        frame = requestAnimationFrame(() => due() && setShown(true));
      });
    };
    come();
    const timer = window.setInterval(come, CHECK_EVERY);
    comeRef.current = come;
    return () => {
      window.clearInterval(timer);
      comeRef.current = null;
      cancelAnimationFrame(frame);
      setShown(false);
    };
  }, [welcome, testing, audioRef]);

  // Listens as soon as the stream plays: called before it is known what is on air, he comes once it is.
  const streaming = isPlaying && mode !== "archive";
  useEffect(() => {
    if (!streaming) return;
    let typed = "";
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || el?.isContentEditable || el?.closest?.("input, textarea, select")) return;
      if (e.key.length !== 1) return;
      typed = (typed + e.key.toLowerCase()).slice(-CALL.length);
      if (typed !== CALL) return;
      typed = "";
      listened = LISTEN;
      comeRef.current?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [streaming]);

  const shoo = () => {
    listened = 0;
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
