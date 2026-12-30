import { blockArt } from "@/lib/block-art";

/** The artwork of a music block, see lib/block-art. The address holds everything it depends on, so it never changes. */
export function GET(request: Request) {
   const q = new URL(request.url).searchParams;
   const int = (key: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(q.get(key))) || 0));
   const svg = blockArt((q.get("name") ?? "").slice(0, 100), { draw: int("draw", 0, 99), inks: int("inks", 0, 99) }, int("w", 40, 1200), int("h", 40, 800));
   return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=604800" } });
}
