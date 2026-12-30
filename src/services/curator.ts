import { createHash } from "crypto";

/**
 * What is on air right now, from the curator (TLIS Kurátor, the stream server's calendar).
 * It is the single source for "now playing":
 *   live     the studio is connected; `episodeId`/`title` come from the Live block in the calendar,
 *            both null when nobody planned the broadcast
 *   episode  a pre-recorded show scheduled in the calendar is playing
 *   music    the normal rotation; `title`/`artist` are the current song (null if unknown)
 * This replaces the manual `stream.current_episode` field in the CMS.
 */
export interface CuratorSong {
   title: string;
   artist: string | null;
   addedBy: string | null;
   segment: string | null;
   segmentOwner: string | null;
}

export interface CuratorNow {
   state: "live" | "episode" | "music";
   title: string | null;
   artist: string | null;
   episodeId: string | null;
   planned: boolean;
   startedAt: number | null;
   /** music only: who put the song in the library, the blok it plays in and whose blok that is */
   addedBy?: string | null;
   segment?: string | null;
   segmentOwner?: string | null;
   /** the last songs before this one, newest first */
   history?: CuratorSong[];
}

/**
 * Only a site that plays the curator's stream has CURATOR_URL. Without it "now playing" stays as before: the title and
 * episode set in the CMS, then Icecast.
 */
export const usesCurator = (): boolean => !!process.env.CURATOR_URL;

// Every open page asks every 5 s; the curator is asked once for all of them.
const KEEP_MS = 3000;
let kept: { at: number; now: Promise<CuratorNow | null> } | null = null;

/** null when CURATOR_URL is not set or the curator does not answer in time. */
export function getCuratorNow(): Promise<CuratorNow | null> {
   if (!kept || Date.now() - kept.at > KEEP_MS) kept = { at: Date.now(), now: askCurator() };
   return kept.now;
}

async function askCurator(): Promise<CuratorNow | null> {
   const base = process.env.CURATOR_URL;
   if (!base) return null;
   try {
      const r = await fetch(`${base.replace(/\/$/, "")}/api/public/now`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
      if (!r.ok) return null;
      return (await r.json()) as CuratorNow;
   } catch {
      return null;
   }
}

export type ListenEvent = "play" | "beat" | "stop" | "error";

/**
 * Tells the curator that someone is listening to the stream; it looks up itself what is on air. The listener is sent
 * as a one-way code, never the cookie, IP or browser. A failure is only logged: it must not disturb the listener.
 */
export async function reportListen(request: Request, listener: { sessionId: string; isAnonymous: boolean }, event: ListenEvent, locale: string): Promise<void> {
   const base = process.env.CURATOR_URL;
   if (!base) return;
   const ua = request.headers.get("user-agent") ?? "";
   const device = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? "tablet" : /Mobi|iPhone|Android/i.test(ua) ? "phone" : "computer";
   try {
      const r = await fetch(`${base.replace(/\/$/, "")}/api/public/listen`, {
         method: "POST",
         headers: { "Content-Type": "application/json" },
         body: JSON.stringify({
            session: createHash("sha256").update(`curator|${listener.sessionId}`).digest("hex").slice(0, 32),
            anonymous: listener.isAnonymous,
            event,
            site: request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "",
            device,
            locale,
         }),
         signal: AbortSignal.timeout(3000),
      });
      if (!r.ok) console.warn("Curator refused a listening report:", r.status);
   } catch (err) {
      console.warn("Curator did not take a listening report:", err);
   }
}

/** A show is on air: a real studio broadcast or a pre-recorded episode. */
export const isShow = (n: CuratorNow): boolean => n.state !== "music";

/** What is planned on the stream: only the top of the curator's calendar, never the layers below it. */
export interface CuratorPlan {
   name: string;
   /** playlist = music, single = one recorded file, live = a planned studio broadcast */
   kind: "playlist" | "single" | "live";
   episodeId: string | null;
   start: number;
   end: number;
}

/** null when CURATOR_URL is not set or the curator does not answer in time. */
export async function getCuratorSchedule(from: number, to: number): Promise<{ blocks: CuratorPlan[]; live: CuratorPlan[] } | null> {
   const base = process.env.CURATOR_URL;
   if (!base) return null;
   try {
      const r = await fetch(`${base.replace(/\/$/, "")}/api/public/schedule?from=${from}&to=${to}`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(5000) });
      return r.ok ? await r.json() : null;
   } catch {
      return null;
   }
}
