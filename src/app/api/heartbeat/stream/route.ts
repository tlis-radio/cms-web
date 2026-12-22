import { NextRequest, NextResponse } from "next/server";
import { trackStreamSegment } from "@/lib/statistics";
import { resolveSessionId } from "@/lib/session";
import CmsApiService, { getDirectusInstance } from "@/services/cms-api-service";
import { getCuratorNow, isShow, reportListen, usesCurator, type ListenEvent } from "@/services/curator";
import { createItem, readItem, updateItem } from "@directus/sdk";

export const dynamic = "force-dynamic";

/**
 * Heartbeat endpoint for segment tracking.
 *
 * POST /api/heartbeat/stream
 * Body: {} - the listener is identified server-side, see resolveSessionId.
 */
export async function POST(request: NextRequest) {
  try {

    const { sessionId, isAnonymous } = resolveSessionId(request);
    const body = await request.json().catch(() => null);
    const event: ListenEvent = ["play", "stop", "error"].includes(body?.event) ? body.event : "beat";
    // Before the switch below: that one is for the CMS, CURATOR_URL is the switch for the curator
    await reportListen(request, { sessionId, isAnonymous }, event, typeof body?.locale === "string" ? body.locale : "");
    if (event !== "beat") return NextResponse.json({ ok: true });

    const enabled = process.env.TRACKER_ENABLED === 'true';
    if (!enabled) {
        return NextResponse.json(
            { error: 'Tracking is disabled' },
            { status: 403 }
        );
    }

    // Which episode is on air and since when comes from the curator (a studio broadcast with a Live block, or a
    // scheduled pre-recorded episode). Music and unplanned broadcasts have no episode: nothing to count.
    // A site without the curator still takes them from the CMS field.
    let onAir: { episodeId: string; startedAt: number } | null = null;
    if (usesCurator()) {
      const now = await getCuratorNow();
      if (now && isShow(now) && now.episodeId && now.startedAt) onAir = { episodeId: now.episodeId, startedAt: now.startedAt };
    } else {
      const current = await CmsApiService.Stream.getCurrentStream();
      const startedAt = current ? new Date(current.updated_at).getTime() : 0;
      if (current?.current_episode && startedAt) onAir = { episodeId: current.current_episode.id, startedAt };
    }
    if (!onAir) return NextResponse.json({ok:true});

    const elapsedSeconds = Math.floor((Date.now() - onAir.startedAt) / 1000);
    const segmentIndex = Math.floor(elapsedSeconds / 15);

    const episodeId = onAir.episodeId;

    const { isFirstHeartbeat } = await trackStreamSegment(
      sessionId,
      episodeId,
      segmentIndex,
      isAnonymous
    );

    // Only the first heartbeat counts, and that now comes from the session row
    // rather than a per-process Set that reset on every deploy.
    if (isFirstHeartbeat) {
      try {
        const episode = await getDirectusInstance().request(readItem("Episodes", episodeId));
        await Promise.all([
          // Public decoration only - see models/episode.ts.
          getDirectusInstance().request(updateItem("Episodes", episodeId, { Views: (episode.Views || 0) + 1 })),
          getDirectusInstance().request(createItem("track_views", { episode: episodeId })),
        ]);
      } catch (err) {
        console.error("Stream view tracking failed:", err);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Heartbeat error:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
