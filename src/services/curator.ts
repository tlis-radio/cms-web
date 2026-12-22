/**
 * What is on air right now, from the curator (TLIS Kurátor, the stream server's calendar).
 * It is the single source for "now playing":
 *   live     the studio is connected; `episodeId`/`title` come from the Live block in the calendar,
 *            both null when nobody planned the broadcast
 *   episode  a pre-recorded show scheduled in the calendar is playing
 *   music    the normal rotation; `title`/`artist` are the current song (null if unknown)
 * This replaces the manual `stream.current_episode` field in the CMS.
 */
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
}

/** null when CURATOR_URL is not set or the curator does not answer in time. */
export async function getCuratorNow(): Promise<CuratorNow | null> {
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

/** A show is on air: a real studio broadcast or a pre-recorded episode. */
export const isShow = (n: CuratorNow): boolean => n.state !== "music";
