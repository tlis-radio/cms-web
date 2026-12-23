"use client";

// Only for trying out the talking cockroach on archive episodes. Not for the live site: delete before merging.
import {usePlayer} from "@/context/PlayerContext";

const EPISODES = [
  {title: "GymFinder Podcast #S01E04 - Juraj Bóna", audio: "cad6763c-5228-4582-b603-1ca58722675a"},
  {title: "GymFinder Podcast #S02E01 - Damián Rebro", audio: "33bbedb1-b6f9-4d58-ab5b-02ba40d35a3c"},
  {title: "Alternator #S02E08 - music with talking in between", audio: "93fa8ce4-9cf5-404c-b31b-f55642bf1a53"},
];

export default function SvabTest() {
  const {setMode, setSrc, setArchiveName, setIsPlaying} = usePlayer();
  const play = (e: (typeof EPISODES)[number]) => {
    setMode("archive");
    setArchiveName(e.title);
    setSrc(`${process.env.NEXT_PUBLIC_DIRECTUS_URL}/assets/${e.audio}`);
    setIsPlaying(true);
  };
  return (
    <div className="flex flex-col items-center gap-4 py-24 text-white">
      {EPISODES.map((e) => (
        <button key={e.audio} onClick={() => play(e)} className="rounded bg-[#d43c4a] px-4 py-2">{e.title}</button>
      ))}
    </div>
  );
}
