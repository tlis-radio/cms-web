import { readItems } from "@directus/sdk";
import CmsApiService, { getDirectusInstance } from "./cms-api-service";
import { getCuratorNow, getCuratorSchedule, isShow, type CuratorPlan } from "./curator";
import { cleanName, fromWall, minuteOfWeek, parseLocal, programsOfWeek, weekStart, type Entry, type Program, type ShowInfo } from "@/lib/harmonogram";

/** How far ahead the page goes: this week and three more. */
export const WEEKS = 4;
const DAY_MS = 86_400_000;
const HOUR = 3_600_000;

interface EpisodeRow { id: string | number; Title: string | null; Cover: string | null; Date: string | null; Audio?: { duration?: number | null } | null }
const FIELDS = ["id", "Title", "Cover", "Date", "Audio.duration"];

export interface Schedule {
   monday: number; // wall clock, see lib/harmonogram
   programs: Program[];
   /** what is on right now; null when nothing is planned for now */
   now: Program | null;
   /** the next shows, and the next things of any kind */
   shows: Array<Program & { monday: number }>;
   next: Array<Program & { monday: number }>;
   /** the music of all weeks, so that a block looks the same in each of them */
   music: string[];
}

async function episodesWhere(filter: object): Promise<EpisodeRow[]> {
   try {
      return (await getDirectusInstance().request(readItems("Episodes", { fields: FIELDS, filter: { ...filter, status: { _eq: "published" } }, sort: ["Date"], limit: 100 }))) as EpisodeRow[];
   } catch (error) {
      console.error("Error fetching episodes for the schedule:", error);
      return [];
   }
}

async function showOf(episode: EpisodeRow): Promise<ShowInfo> {
   const show = await CmsApiService.Show.getShowByEpisodeId(episode.id).catch(() => null);
   return {
      title: show?.Title ?? episode.Title ?? "Radio TLIS",
      episode: show ? episode.Title : null,
      cover: episode.Cover ?? show?.Cover ?? null,
      href: show ? `/relacie/${show.Slug}?programEpisode=${episode.id}` : null,
   };
}

/** Directus gives the length in seconds or in milliseconds, depending on its version. */
const lengthOf = (e: EpisodeRow) => {
   const d = e.Audio?.duration;
   return d ? (d > 36_000 ? d : d * 1000) : HOUR;
};

/** Everything planned from this Monday for `WEEKS` weeks, in painting order: music, recorded shows, the studio. */
async function entries(monday: number): Promise<Entry[] | null> {
   const from = fromWall(monday), to = fromWall(monday + WEEKS * 7 * DAY_MS);
   const plan = await getCuratorSchedule(from, to);
   if (!plan) return null;

   // Shows announced in the CMS are on the homepage; from today on they are here too, unless the curator has them.
   const today = weekStart(Date.now()) + Math.floor(minuteOfWeek(Date.now(), weekStart(Date.now())) / 1440) * DAY_MS;
   const iso = (wall: number) => new Date(wall).toISOString().slice(0, 19);
   const shown = [...plan.blocks.filter((b) => b.kind === "single"), ...plan.live];
   const planned = new Set(shown.map((s) => s.episodeId).filter((id): id is string => !!id));
   const [known, announced] = await Promise.all([
      planned.size ? episodesWhere({ id: { _in: [...planned] } }) : [],
      episodesWhere({ Date: { _gte: iso(today), _lt: iso(monday + WEEKS * 7 * DAY_MS) } }),
   ]);
   const info = new Map(await Promise.all(known.map(async (e) => [String(e.id), await showOf(e)] as const)));

   const asShow = (b: CuratorPlan, type: Entry["type"]): Entry => {
      const show = (b.episodeId && info.get(b.episodeId)) || { title: b.name, episode: null, cover: null, href: null };
      return { name: show.title, type, show, start: b.start, end: b.end };
   };
   const music = plan.blocks.filter((b) => b.kind === "playlist").map((b): Entry => ({ name: cleanName(b.name), type: "music", show: null, start: b.start, end: b.end }));
   const fromCms = await Promise.all(announced.filter((e) => e.Date && !planned.has(String(e.id))).map(async (e): Promise<Entry> => {
      const show = await showOf(e), start = parseLocal(e.Date!);
      return { name: show.title, type: "show", show, start, end: start + lengthOf(e) };
   }));
   return [...music, ...fromCms, ...plan.blocks.filter((b) => b.kind === "single").map((b) => asShow(b, "show")), ...plan.live.map((b) => asShow(b, "live"))];
}

/** null when the curator does not answer. */
export async function getSchedule(offset: number): Promise<Schedule | null> {
   const now = Date.now(), first = weekStart(now);
   const [all, onAir] = await Promise.all([entries(first), getCuratorNow()]);
   if (!all) return null;

   const weeks = Array.from({ length: WEEKS }, (_, i) => {
      const monday = first + i * 7 * DAY_MS;
      return { monday, programs: programsOfWeek(all, monday) };
   });
   const minute = minuteOfWeek(now, first);
   const ahead = weeks.flatMap((w, i) => w.programs.filter((p) => i || p.start > minute).map((p) => ({ ...p, monday: w.monday })));

   // The studio may be on without a plan, or longer than planned: what really plays wins over the calendar.
   let current = weeks[0].programs.find((p) => p.start <= minute && minute < p.end) ?? null;
   if (onAir && isShow(onAir) && current?.type === "music") {
      const [episode] = onAir.episodeId ? await episodesWhere({ id: { _eq: onAir.episodeId } }) : [];
      const show = episode ? await showOf(episode) : { title: onAir.title ?? "Radio TLIS", episode: null, cover: null, href: null };
      const start = onAir.startedAt ? Math.max(0, minuteOfWeek(onAir.startedAt, first)) : current.start;
      current = { name: show.title, type: onAir.state === "live" ? "live" : "show", show, start, end: current.end };
   }
   return {
      ...weeks[offset],
      now: current,
      shows: ahead.filter((p) => p.type !== "music").slice(0, 3),
      next: ahead.slice(0, 3),
      music: [...new Set(weeks.flatMap((w) => w.programs).filter((p) => p.type === "music").map((p) => p.name))],
   };
}
