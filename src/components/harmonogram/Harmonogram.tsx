"use client";

import React, { useEffect, useMemo, useState } from "react";
import classNames from "classnames";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronLeft, faChevronRight, faPause, faPlay } from "@fortawesome/free-solid-svg-icons";
import { UmamiTrack } from "@/components/Analytics";
import { usePlayer } from "@/context/PlayerContext";
import { artFor, artUrl, INKS, type Art } from "@/lib/block-art";
import { blocksOf, DAY, minuteOfWeek, timeOf, timeRange, weekStart, type Block, type Program } from "@/lib/harmonogram";
import { Link } from "@/navigation";
import type { Schedule } from "@/services/schedule";
import "./harmonogram.css";

const DAY_MS = 86_400_000;
const ROW = 88, TODAY_ROW = 128, GAP = 6; // px
const HEADER = 84, PLAYER = 84; // px, what covers the page at the top and at the bottom
const HOURS = [0, 3, 6, 9, 12, 15, 18, 21, 24];
const MUSIC_CARD_BELOW = 150; // minutes; a longer block has room for its whole label

const cover = (id: string, size: number) => `${process.env.NEXT_PUBLIC_DIRECTUS_URL}/assets/${id}?width=${size}&height=${size}&fit=cover&quality=75&format=webp`;

/** Dates are counted on the station's clock (lib/harmonogram), which is written as UTC. */
function useDates() {
   const locale = useLocale();
   return useMemo(() => {
      const format = (options: Intl.DateTimeFormatOptions) => {
         const f = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
         return (t: number) => f.format(t);
      };
      const weekday = format({ weekday: "short" }), long = format({ weekday: "long" });
      const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
      const date = (t: number) => `${new Date(t).getUTCDate()}. ${new Date(t).getUTCMonth() + 1}.`;
      return { short: (t: number) => upper(weekday(t).replace(".", "")), long: (t: number) => upper(long(t)), date };
   }, [locale]);
}

/** A print, or the cover of a show. */
const Picture: React.FC<{ program: Program; arts: Map<string, Art>; size: number }> = ({ program, arts, size }) => {
   const art = arts.get(program.name);
   const src = program.show?.cover ? cover(program.show.cover, size) : program.type === "music" && art ? artUrl(program.name, art, 400, 400) : null;
   return src
      ? <img src={src} alt="" className="h-full w-full object-cover" />
      : <span className="flex h-full w-full items-center justify-center bg-[#d43c4a] p-[18%]"><img src="/images/03_TLIS_logo2020_white_no-bkg.svg" alt="" className="w-full" /></span>;
};

/** What is on now, in the look of the homepage's first column. */
const OnAir: React.FC<{ program: Program | null; arts: Map<string, Art> }> = ({ program, arts }) => {
   const t = useTranslations("Harmonogram");
   const { mode, setMode, isPlaying, setIsPlaying } = usePlayer();
   const playing = mode === "stream" && isPlaying;
   const toggle = () => {
      UmamiTrack("harmonogram_play", { playing: !playing });
      setMode("stream");
      setIsPlaying(!playing);
   };

   return (
      <div className="relative aspect-[3/2] w-full overflow-hidden rounded-lg bg-[#1c1c1c] shadow-lg md:aspect-square">
         {program && <Picture program={program} arts={arts} size={600} />}
         <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 bg-gradient-to-t from-black/95 via-black/75 to-transparent p-4 pt-20">
            <div className="min-w-0 flex-1">
               <p className="text-sm text-gray-200">{program?.type === "live" ? t("live_now") : t("on_now")}</p>
               <h2 className="font-argentumSansBold text-lg line-clamp-2">{program?.name ?? "Radio TLIS"}</h2>
               {program && <p className="text-sm tabular-nums text-gray-200">[ {timeRange(program)} ]</p>}
            </div>
            <button type="button" onClick={toggle} aria-label={playing ? t("pause") : t("play")} className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-[#d43c4a] text-white transition-colors hover:bg-[#b83744]">
               <FontAwesomeIcon icon={playing ? faPause : faPlay} className={playing ? undefined : "ml-0.5"} />
            </button>
         </div>
      </div>
   );
};

const Upcoming: React.FC<{ title: string; list: Schedule["next"]; arts: Map<string, Art>; empty?: string; className?: string }> = ({ title, list, arts, empty, className }) => {
   const t = useTranslations("Harmonogram");
   const dates = useDates();
   return (
      <section className={classNames("rounded-lg bg-[#1c1c1c] p-4 shadow-lg", className)}>
         <h2 className="mb-3 text-lg font-semibold">{title}</h2>
         {!list.length && <p className="text-sm text-gray-400">{empty}</p>}
         <ul className="flex flex-col gap-3">
            {list.map((p) => {
               const day = p.monday + Math.floor(p.start / DAY) * DAY_MS;
               const row = (
                  <>
                     <span className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg"><Picture program={p} arts={arts} size={112} /></span>
                     <span className="min-w-0">
                        <span className="block truncate font-argentumSansMedium text-sm transition-colors group-hover:text-[#e8606c]">{p.name}</span>
                        <span className="block text-xs tabular-nums text-gray-400">{p.type === "live" && <span className="text-[#f08a93]">{t("live")} </span>}{dates.short(day)} {dates.date(day)} [ {timeRange(p)} ]</span>
                     </span>
                  </>
               );
               return (
                  <li key={`${p.monday}-${p.start}`}>
                     {p.show?.href ? <Link href={p.show.href} className="group flex items-center gap-3">{row}</Link> : <div className="flex items-center gap-3">{row}</div>}
                  </li>
               );
            })}
         </ul>
      </section>
   );
};

/** Opens over the calendar: the cover of a show, or the full name of a block too narrow to print it. */
const Card: React.FC<{ block: Block; date: string; up: boolean }> = ({ block: { program, from, to }, date, up }) => {
   const t = useTranslations("Harmonogram");
   const width = program.show ? 248 : 200;
   return (
      <div
         className={classNames("hg-card pointer-events-none absolute z-20 overflow-hidden rounded-lg bg-[#2e2b2c] shadow-2xl", up ? "bottom-full mb-2" : "top-full mt-2")}
         style={{ width, left: `clamp(0px, calc(${((from + to) / 2 / DAY) * 100}% - ${width / 2}px), calc(100% - ${width}px))` }}
      >
         {program.show?.cover && <img src={cover(program.show.cover, 500)} alt="" className="aspect-square w-full object-cover" />}
         <div className="p-3">
            {program.type === "live" && <p className="text-xs text-[#f08a93]">{t("live")}</p>}
            <p className="font-argentumSansBold text-sm">{program.name}</p>
            {program.show?.episode && <p className="mt-1 line-clamp-2 text-xs text-gray-300">{program.show.episode}</p>}
            <p className="mt-1 text-xs tabular-nums text-gray-300">{date} <span className="whitespace-nowrap">[ {timeRange(program)} ]</span></p>
         </div>
      </div>
   );
};

/** A block of the calendar. `print` is its piece of the artwork. */
const BlockTile: React.FC<{ block: Block; art?: Art; print?: React.CSSProperties; past: boolean; played?: number; oneLine?: boolean; className?: string; style?: React.CSSProperties; onOpen?: (e: React.SyntheticEvent<HTMLElement>) => void; onClose?: () => void }> = ({ block, art, print, past, played, oneLine, className, style, onOpen, onClose }) => {
   const { program } = block;
   const inks = art && INKS[art.inks];
   // red is for shows: bright when the studio is live, dark when it is a recording
   const inside = (
      <span className={classNames("hg-block relative block h-full w-full overflow-hidden rounded-md transition-opacity", program.type === "live" ? "bg-[#d43c4a]" : "bg-[#96120F]", { "opacity-35 group-hover:opacity-100": past })} style={print}>
         {!!played && <span className="absolute inset-y-0 left-0 bg-black/55" style={{ width: `${played * 100}%` }} />}
         <span className="hg-label" style={inks ? { background: inks.paper, color: inks.text } : { color: "#fff" }}>
            {/* "Pumptracks | GymFinder" is two names: two lines in a narrow block */}
            {(oneLine ? [program.name] : program.name.split(" | ")).map((part, _, all) => <span key={part} className={classNames("hg-name font-argentumSansBold text-[13px]", { "hg-name-whole": all.length === 1 })}>{part}</span>)}
            <span className="hg-time block truncate text-xs tabular-nums">{timeRange(program)}</span>
         </span>
      </span>
   );
   const shared = {
      className: classNames("group block outline-none focus-visible:ring-2 focus-visible:ring-white rounded-md text-left", className),
      style,
      onMouseEnter: onOpen, onMouseLeave: onClose, onFocus: onOpen, onBlur: onClose,
   };
   const label = `${program.name}, ${timeRange(program)}`;
   if (program.show?.href) return <Link href={program.show.href} aria-label={label} {...shared}>{inside}</Link>;
   return <div tabIndex={onOpen ? 0 : undefined} {...shared}>{inside}</div>;
};

const Harmonogram: React.FC<{ schedule: Schedule; week: number; weeks: number; now: number }> = ({ schedule, week, weeks, now: serverNow }) => {
   const t = useTranslations("Harmonogram");
   const dates = useDates();
   const router = useRouter();
   const { monday, programs, now: current, shows, next, music } = schedule;

   const [now, setNow] = useState(serverNow);
   useEffect(() => {
      const timer = setInterval(() => setNow(Date.now()), 20_000);
      return () => clearInterval(timer);
   }, []);
   const minute = minuteOfWeek(now, weekStart(now));
   const today = week === 0 ? Math.floor(minute / DAY) : -1;

   // The first column comes from the server: ask again when what is on ends.
   const over = !!current && (minute >= current.end || minute < current.start);
   useEffect(() => {
      if (over) router.refresh();
   }, [over, router]);

   const [openCard, setOpenCard] = useState<{ key: string; up: boolean } | null>(null);
   const openAt = (key: string) => (e: React.SyntheticEvent<HTMLElement>) => {
      const { top, bottom } = e.currentTarget.getBoundingClientRect();
      setOpenCard({ key, up: top - HEADER > window.innerHeight - PLAYER - bottom });
   };
   const [pickedDay, setPickedDay] = useState<number | null>(null);
   const day = pickedDay ?? Math.max(0, today);

   const blocks = useMemo(() => blocksOf(programs), [programs]);
   const arts = useMemo(() => artFor(music), [music]);

   const height = (d: number) => (d === today ? TODAY_ROW : ROW);
   const top = (d: number) => Array.from({ length: d }, (_, i) => height(i) + GAP).reduce((a, b) => a + b, 0);

   // All blocks of one name share one poster, laid over the whole week. Each shows the strip that is under it.
   const posters = new Map<string, { from: number; to: number; first: number; last: number }>();
   for (const { program, day: d, from, to } of blocks) {
      const p = posters.get(program.name);
      posters.set(program.name, p ? { from: Math.min(p.from, from), to: Math.max(p.to, to), first: Math.min(p.first, d), last: Math.max(p.last, d) } : { from, to, first: d, last: d });
   }
   const strip = (b: Block): React.CSSProperties | undefined => {
      const art = arts.get(b.program.name), p = posters.get(b.program.name);
      if (b.program.type !== "music" || !art || !p) return undefined;
      const h = top(p.last) + height(p.last) - top(p.first), width = p.to - p.from, own = b.to - b.from;
      return {
         backgroundImage: `url("${artUrl(b.program.name, art, (width / 60) * 48, 7 * ROW + 6 * GAP + TODAY_ROW - ROW > h ? h : 7 * ROW + 6 * GAP + TODAY_ROW - ROW)}")`,
         backgroundSize: `${(width / own) * 100}% ${h}px`,
         backgroundPosition: `${width === own ? 0 : ((b.from - p.from) / (width - own)) * 100}% ${top(p.first) - top(b.day)}px`,
         backgroundColor: INKS[art.inks].paper,
      };
   };
   const whole = (b: Block): React.CSSProperties | undefined => {
      const art = arts.get(b.program.name);
      return b.program.type === "music" && art ? { backgroundImage: `url("${artUrl(b.program.name, art, 360, 240)}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined;
   };

   const dayName = (t: number) => `${dates.long(t)} ${dates.date(t)}`;
   const startOf = (b: Block) => b.day * DAY + b.from, endOf = (b: Block) => b.day * DAY + b.to;
   const isPast = (b: Block) => week === 0 && endOf(b) <= minute;
   const played = (b: Block) => (week === 0 && startOf(b) <= minute && minute < endOf(b) ? (minute - startOf(b)) / (b.to - b.from) : undefined);

   const arrow = (to: number, icon: typeof faChevronLeft, label: string) => {
      const look = "flex h-9 w-9 items-center justify-center rounded-full text-sm text-white transition-colors";
      return to < 0 || to >= weeks
         ? <span aria-hidden className={`${look} bg-white/5 opacity-40`}><FontAwesomeIcon icon={icon} /></span>
         : <Link href={to ? `/harmonogram?week=${to}` : "/harmonogram"} scroll={false} aria-label={label} onClick={() => setPickedDay(null)} className={`${look} bg-white/10 hover:bg-white/20`}><FontAwesomeIcon icon={icon} /></Link>;
   };

   return (
      <div className="grid grid-cols-1 items-start gap-6 min-[1440px]:grid-cols-[304px_minmax(0,1fr)]">
         {/* on a phone the calendar comes right after what is on now */}
         <div className="contents min-w-0 gap-6 md:grid md:grid-cols-[240px_1fr_1fr] min-[1440px]:grid-cols-1">
            <OnAir program={current} arts={arts} />
            <Upcoming title={t("shows")} list={shows} arts={arts} empty={t("no_shows")} className="max-md:order-last" />
            <Upcoming title={t("next")} list={next} arts={arts} className="max-md:hidden" />
         </div>

         <section className="min-w-0 rounded-lg bg-[#1c1c1c] p-4 shadow-lg" aria-label={t("heading")}>
            <div className="mb-4 flex items-center gap-2">
               <h2 className="mr-auto text-xl font-semibold tabular-nums">{dates.date(monday)} - {dates.date(monday + 6 * DAY_MS)}</h2>
               {arrow(week - 1, faChevronLeft, t("previous_week"))}
               {arrow(week + 1, faChevronRight, t("next_week"))}
            </div>

            {/* a week: days under each other, the day runs from left to right */}
            <div className="hidden lg:block">
               <div className="relative mb-2 ml-16 h-4 text-xs tabular-nums text-gray-400" aria-hidden>
                  {HOURS.map((h) => (
                     <span key={h} className={classNames("absolute", h === 24 ? "-translate-x-full" : h && "-translate-x-1/2")} style={{ left: `${(h / 24) * 100}%` }}>{timeOf(h === 24 ? 0 : h * 60)}</span>
                  ))}
               </div>
               <div className="flex flex-col" style={{ gap: GAP }}>
                  {Array.from({ length: 7 }, (_, d) => {
                     const date = monday + d * DAY_MS;
                     const list = blocks.filter((b) => b.day === d);
                     const open = list.find((b) => `${d}-${b.from}` === openCard?.key);
                     return (
                        <div key={d} className="flex" style={{ height: height(d) }}>
                           <div className={classNames("flex w-16 flex-shrink-0 flex-col justify-center", { "text-[#e8606c]": d === today })}>
                              <span className="font-argentumSansBold text-lg leading-6">{dates.short(date)}</span>
                              <span className={classNames("text-xs tabular-nums", { "text-gray-400": d !== today })}>{dates.date(date)}</span>
                           </div>
                           <div className="relative min-w-0 flex-1">
                              {list.map((b) => {
                                 const card = !!b.program.show || b.to - b.from < MUSIC_CARD_BELOW;
                                 return (
                                    <BlockTile
                                       key={b.from}
                                       block={b}
                                       art={b.program.type === "music" ? arts.get(b.program.name) : undefined}
                                       print={strip(b)}
                                       past={isPast(b)}
                                       played={played(b)}
                                       className="absolute inset-y-0"
                                       style={{ left: `calc(${(b.from / DAY) * 100}% + 1px)`, width: `calc(${((b.to - b.from) / DAY) * 100}% - 2px)` }}
                                       onOpen={card ? openAt(`${d}-${b.from}`) : undefined}
                                       onClose={card ? () => setOpenCard(null) : undefined}
                                    />
                                 );
                              })}
                              {d === today && (
                                 <div className="pointer-events-none absolute -inset-y-1 z-10 w-0.5 -translate-x-1/2 bg-white" style={{ left: `${((minute % DAY) / DAY) * 100}%` }}>
                                    <span className="absolute left-1/2 top-0 -translate-x-1/2 rounded bg-white px-1.5 text-xs font-semibold leading-5 tabular-nums text-[#1c1c1c]">{timeOf(minute)}</span>
                                 </div>
                              )}
                              {open && openCard && <Card up={openCard.up} block={open} date={dayName(monday + Math.floor(open.program.start / DAY) * DAY_MS)} />}
                           </div>
                        </div>
                     );
                  })}
               </div>
            </div>

            {/* a phone: one day from top to bottom */}
            <div className="lg:hidden">
               <div className="mb-4 grid grid-cols-7 gap-1">
                  {Array.from({ length: 7 }, (_, d) => (
                     <button key={d} type="button" aria-pressed={d === day} onClick={() => setPickedDay(d)} className={classNames("flex h-12 flex-col items-center justify-center rounded-lg transition-colors", d === day ? "bg-[#d43c4a]" : "bg-white/5 hover:bg-white/10")}>
                        <span className="font-argentumSansBold text-sm leading-5">{dates.short(monday + d * DAY_MS)}</span>
                        <span className={classNames("text-xs leading-4 tabular-nums", d === day ? "text-white" : "text-gray-400")}>{new Date(monday + d * DAY_MS).getUTCDate()}.</span>
                     </button>
                  ))}
               </div>
               <div className="flex flex-col gap-1.5">
                  {blocks.filter((b) => b.day === day).map((b) => (
                     <div key={b.from} className="flex gap-3" style={{ height: isPast(b) ? 52 : Math.min(200, Math.max(76, ((b.to - b.from) / 60) * 22)) }}>
                        <span className="w-11 flex-shrink-0 pt-1 text-xs tabular-nums text-gray-400">{timeOf(b.from)}</span>
                        <BlockTile block={b} art={b.program.type === "music" ? arts.get(b.program.name) : undefined} print={whole(b)} past={isPast(b)} oneLine className="relative min-w-0 flex-1" />
                        {b.program.show?.cover && <img src={cover(b.program.show.cover, 152)} alt="" className={classNames("aspect-square h-full flex-shrink-0 rounded-md object-cover", { "opacity-35": isPast(b) })} />}
                     </div>
                  ))}
               </div>
            </div>
         </section>
      </div>
   );
};

export default Harmonogram;
