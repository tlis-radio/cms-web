/**
 * The week of the Harmonogram page, made from the curator's calendar. Everything is in the station's local time
 * (Europe/Bratislava), whatever the clock of the server or of the visitor says: a moment is a minute of the week,
 * 0 = Monday 00:00.
 */

/** What a show looks like on the page. Music has none: its artwork is drawn from its name. */
export interface ShowInfo {
   title: string;
   episode: string | null;
   cover: string | null;
   href: string | null;
}

/** live: the studio is on; show: a recorded show, or one only announced in the CMS; music: a playlist */
export type ProgramType = "live" | "show" | "music";

export interface Entry {
   name: string;
   type: ProgramType;
   show: ShowInfo | null;
   start: number; // ms
   end: number;
}

/** One thing on air, uncut. */
export interface Program {
   name: string;
   type: ProgramType;
   show: ShowInfo | null;
   start: number; // minutes of the week
   end: number;
}

/** The part of a program that falls on one day. */
export interface Block {
   program: Program;
   day: number; // 0 = Monday
   from: number; // minutes of the day
   to: number;
}

export const DAY = 1440;
const WEEK = 7 * DAY;
const DAY_MS = 86_400_000;
const ZONE = "Europe/Bratislava";

/** Anything shorter than this is not shown at all; its time goes to what played before it. */
const MIN_LENGTH = 10;

const zoned = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" });

/** The station's wall clock at `t`, written as if it were UTC so that it can be counted with. */
function wall(t: number): number {
   const p = Object.fromEntries(zoned.formatToParts(t).map((x) => [x.type, Number(x.value)]));
   return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/** The moment at which the station's clock shows `w` (the opposite of `wall`). */
export function fromWall(w: number): number {
   const guess = w - (wall(w) - w);
   return guess - (wall(guess) - w);
}

/** Monday 00:00 on the wall clock, `offset` weeks from this one. */
export function weekStart(now: number, offset = 0): number {
   const today = Math.floor(wall(now) / DAY_MS) * DAY_MS;
   return today + (offset * 7 - ((new Date(today).getUTCDay() + 6) % 7)) * DAY_MS;
}

export const minuteOfWeek = (t: number, monday: number) => Math.floor((wall(t) - monday) / 60_000);

/** "2026-12-25T12:00:00" from the CMS names no zone: it is the station's time. */
export const parseLocal = (date: string): number => (/(Z|[+-]\d\d:?\d\d)$/.test(date) ? Date.parse(date) : fromWall(Date.parse(`${date}Z`)));

/** "Večer 18-24" is "Večer": the page draws the hours, the name need not repeat them. */
export const cleanName = (name: string) => name.replace(/\s*\d{1,2}(:\d\d)?\s*[-–]\s*\d{1,2}(:\d\d)?\s*$/, "").trim() || name;

/** The entries painted over each other in order, so a later one covers an earlier one. */
export function programsOfWeek(entries: Entry[], monday: number): Program[] {
   const minutes = new Int32Array(WEEK).fill(-1);
   const inWeek = (t: number) => Math.min(WEEK, Math.max(0, minuteOfWeek(t, monday)));
   entries.forEach((e, i) => minutes.fill(i, inWeek(e.start), inWeek(e.end)));

   type Run = { i: number; start: number; end: number };
   const isSame = (a: number, b: number) => a === b || (a >= 0 && b >= 0 && entries[a].type === "music" && entries[b].type === "music" && entries[a].name === entries[b].name);
   const join = (list: Run[]) => list.reduce<Run[]>((out, r) => {
      const last = out[out.length - 1];
      if (last && isSame(last.i, r.i)) last.end = r.end;
      else out.push({ ...r });
      return out;
   }, []);

   const runs: Run[] = [];
   for (let m = 0; m < WEEK; m++) {
      const last = runs[runs.length - 1];
      if (last?.i === minutes[m]) last.end = m + 1;
      else runs.push({ i: minutes[m], start: m, end: m + 1 });
   }
   const long = join(runs).filter((r) => r.end - r.start >= MIN_LENGTH);
   const filled = long.map((r, k) => ({ i: r.i, start: k ? r.start : 0, end: long[k + 1]?.start ?? WEEK }));

   return join(filled).filter((r) => r.i >= 0).map(({ i, start, end }) => ({ name: entries[i].name, type: entries[i].type, show: entries[i].show, start, end }));
}

/** Programs cut at midnight. */
export function blocksOf(programs: Program[]): Block[] {
   return programs.flatMap((program) => {
      const out: Block[] = [];
      for (let day = Math.floor(program.start / DAY); day * DAY < program.end; day++) {
         out.push({ program, day, from: Math.max(0, program.start - day * DAY), to: Math.min(DAY, program.end - day * DAY) });
      }
      return out;
   });
}

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (m: number) => `${pad(Math.floor(m / 60))}_${pad(m % 60)}`;

/** 17_00 - 18_00, the way TLIS writes time. */
export const timeRange = (p: { start: number; end: number }) => `${clock(p.start % DAY)} - ${clock(p.end % DAY || DAY)}`;
export const timeOf = (minute: number) => clock(minute % DAY);
