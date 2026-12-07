"use client";

// Easter egg: while the live stream plays, every now and then the TLIS cockroach climbs onto the screen and dances
// to whatever is on air right now, then leaves again. `?svab` in the URL brings him straight away and keeps him there.
// Clicking him sends him away so he never stands in the way of reading; pausing and playing the stream brings him back.

import React, {useEffect, useReducer, useRef, useState} from "react";
import {usePlayer} from "@/context/PlayerContext";
import {canTap, tapPlayer} from "./audio/tap";
import {SILENT} from "./audio/analyzer";
import {Character, GROUND_Y, type Pose} from "./character/Character";
import {Dancer, DEFAULT_DANCE} from "./dance";

const ROLL_EVERY = 30_000; // ms between dice rolls while the stream plays
const CHANCE = 0.12; // per roll, so roughly once every four minutes
const STAY = [35_000, 60_000]; // how long one visit lasts (ms)
const COOLDOWN = 120_000; // quiet time after he leaves
const SLIDE = 700; // ms to walk in or out

let shooed = false; // clicked away; pausing the stream clears it
let comeBack = false; // paused after a shoo, so he returns on the next play

const VIEWBOX = `-150 -110 1098 ${GROUND_Y + 110 + 40}`;

export default function Svab() {
  const {isPlaying, mode, audioRef} = usePlayer();
  const live = mode === "stream" && isPlaying;
  const [forced, setForced] = useState(false);
  const [here, setHere] = useState(false); // mounted
  const [shown, setShown] = useState(false); // slid in
  const wasLive = useRef(false);

  useEffect(() => {
    setForced(new URLSearchParams(window.location.search).has("svab"));
  }, []);

  // decide when he comes and goes
  useEffect(() => {
    const paused = wasLive.current && !live;
    wasLive.current = live;
    if (!live) {
      if (paused && shooed) {
        shooed = false;
        comeBack = true;
      }
      setShown(false);
      return;
    }
    if (!canTap() || shooed) {
      setShown(false);
      return;
    }
    let leaveAt = 0;
    let restUntil = 0;
    const come = () => {
      if (!tapPlayer(audioRef.current)) return;
      setHere(true);
      requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      leaveAt = forced ? Infinity : Date.now() + STAY[0] + Math.random() * (STAY[1] - STAY[0]);
    };
    if (forced || comeBack) {
      comeBack = false;
      come();
    }
    const timer = window.setInterval(() => {
      const now = Date.now();
      if (leaveAt && now >= leaveAt) {
        leaveAt = 0;
        restUntil = now + COOLDOWN;
        setShown(false);
      } else if (!leaveAt && !shooed && now >= restUntil && (forced || Math.random() < CHANCE)) come();
    }, forced ? 1000 : ROLL_EVERY);
    return () => window.clearInterval(timer);
  }, [live, forced, audioRef]);

  const shoo = () => {
    shooed = true;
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
      <Dancing audio={audioRef.current} />
    </div>
  );
}

/** Reads the audio and redraws him once per frame; the moves come from ./dance, the analysis from ./audio. */
const Dancing: React.FC<{audio: HTMLAudioElement | null}> = ({audio}) => {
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
      pose.current = dancer.update(state, dt, DEFAULT_DANCE);
      tick();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [audio]);

  return (
    <svg className="w-full h-full overflow-visible" viewBox={VIEWBOX} preserveAspectRatio="xMidYMax meet">
      {/* only his own shape takes clicks; the empty box around him lets them through to the page */}
      <g style={{pointerEvents: "visiblePainted"}}>
        <Character pose={current} />
      </g>
    </svg>
  );
};
