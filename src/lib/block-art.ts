/**
 * Artwork of a music block, drawn from its name: the same name always gives the same print. Two or three flat inks on
 * coloured paper, like a silkscreened gig poster. An svg file, served by /api/block-art.
 */
export interface Inks {
   paper: string;
   ink: string;
   spot: string;
   /** text on the paper */
   text: string;
}

const BLACK = "#1b1817", CREAM = "#f0e4ce";

// No red paper: on this page red means a show.
export const INKS: Inks[] = [
   { paper: CREAM, ink: "#a81f1c", spot: BLACK, text: BLACK },
   { paper: "#2a479f", ink: CREAM, spot: "#ee6c3b", text: CREAM },
   { paper: "#e0a42c", ink: BLACK, spot: "#a81f1c", text: BLACK },
   { paper: "#145c4c", ink: CREAM, spot: "#e0a42c", text: CREAM },
   { paper: "#e2662f", ink: "#2c1233", spot: CREAM, text: "#2c1233" },
   { paper: "#33173d", ink: "#ec89a5", spot: "#e0a42c", text: CREAM },
   { paper: "#ea93aa", ink: "#74121f", spot: BLACK, text: BLACK },
   { paper: "#a7c4cd", ink: "#17262e", spot: "#cf3a45", text: "#17262e" },
   { paper: BLACK, ink: CREAM, spot: "#cf3a45", text: CREAM },
   { paper: "#8b963f", ink: BLACK, spot: CREAM, text: BLACK },
];

function hash(text: string): number {
   let h = 2166136261;
   for (const c of text.normalize("NFC").toLowerCase()) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
   h = Math.imul(h ^ (h >>> 15), 2246822507);
   return (h ^ (h >>> 13)) >>> 0;
}

function dice(seed: number) {
   let a = seed;
   const next = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
   };
   return { next, between: (lo: number, hi: number) => lo + next() * (hi - lo) };
}
type Dice = ReturnType<typeof dice>;

const n = (x: number) => Math.round(x * 10) / 10;
type Draw = (w: number, h: number, c: Inks, d: Dice) => string;

/** Lines pushed around by two slow waves. */
const waves: Draw = (w, h, c, d) => {
   const gap = d.between(15, 21), a = d.between(16, 30), l = d.between(70, 130), l2 = d.between(170, 300), lean = d.between(0.008, 0.02), p = d.between(0, 6);
   let out = "";
   for (let y = -60, i = 0; y < h + 60; y += gap, i++) {
      const at = (x: number) => n(y + a * Math.sin(x / l + y * lean + p) + a * 0.7 * Math.sin(x / l2 - y * lean * 1.7));
      let path = `M-30 ${at(-30)}`;
      for (let x = -6; x < w + 40; x += 24) path += `Q${x} ${at(x)} ${x + 12} ${n((at(x) + at(x + 24)) / 2)}`;
      out += `<path d="${path}" stroke="${i % 7 === 3 ? c.spot : c.ink}"/>`;
   }
   return `<g fill="none" stroke-width="${n(gap * 0.52)}">${out}</g>`;
};

/** Two records laid over each other. */
const records: Draw = (w, h, c, d) => {
   const gap = d.between(13, 18), reach = Math.hypot(w, h);
   const rings = (x: number, y: number, color: string, max: number) => {
      let out = "";
      for (let r = gap; r < max; r += gap) out += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}"/>`;
      return `<g fill="none" stroke="${color}" stroke-width="${n(gap * 0.48)}">${out}</g>`;
   };
   const x = w * d.between(0.15, 0.85), y = h * d.between(0.2, 0.8), small = Math.max(60, Math.min(w, h) * d.between(0.32, 0.45));
   const x2 = w * d.between(0.2, 0.8), y2 = h * d.between(0.15, 0.85);
   return `${rings(x, y, c.ink, reach)}<circle cx="${n(x2)}" cy="${n(y2)}" r="${n(small + gap / 2)}" fill="${c.paper}"/>${rings(x2, y2, c.spot, small)}<circle cx="${n(x2)}" cy="${n(y2)}" r="${n(gap * 1.4)}" fill="${c.ink}"/>`;
};

/** Bent rays from one point. */
const rays: Draw = (w, h, c, d) => {
   const x = w * d.between(0.2, 0.8), y = h * d.between(0.25, 0.75), count = Math.round(d.between(14, 24)), reach = Math.hypot(w, h), bend = d.between(-0.9, 0.9), step = (Math.PI * 2) / count;
   const at = (angle: number, r: number) => `${n(x + Math.cos(angle) * r)} ${n(y + Math.sin(angle) * r)}`;
   let out = "";
   for (let i = 0; i < count; i++) {
      const a = i * step, b = a + step / 2;
      out += `M${n(x)} ${n(y)}Q${at(a, reach / 2)} ${at(a + bend, reach)}L${at(b + bend, reach)}Q${at(b, reach / 2)} ${n(x)} ${n(y)}`;
   }
   const r = Math.max(26, Math.min(w, h) * 0.16);
   return `<path d="${out}" fill="${c.ink}"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${c.spot}"/>`;
};

/** A halftone of two soft lights. */
const halftone: Draw = (w, h, c, d) => {
   const cell = Math.max(15, Math.sqrt((w * h) / 900));
   const lights = [0, 1].map(() => ({ x: w * d.next(), y: h * d.next(), r: d.between(0.3, 0.6) * Math.max(w, h) }));
   let ink = "", spot = "";
   for (let row = 0, y = 0; y < h + cell; y += cell * 0.866, row++) {
      for (let x = row % 2 ? cell / 2 : 0; x < w + cell; x += cell) {
         const [p, q] = lights.map((l) => Math.exp(-(((x - l.x) ** 2 + (y - l.y) ** 2) / l.r ** 2)));
         const r = cell * 0.62 * Math.sqrt(Math.max(p, q) * 0.92 + 0.03);
         const dot = `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}"/>`;
         if (p >= q) ink += dot; else spot += dot;
      }
   }
   return `<g fill="${c.ink}">${ink}</g><g fill="${c.spot}">${spot}</g>`;
};

/** The acoustic foam from the studio walls (and from behind this website). */
const foam: Draw = (w, h, c, d) => {
   const s = d.between(38, 54);
   let light = "", dark = "", mid = "", spot = "";
   for (let y = 0; y < h; y += s) {
      for (let x = 0; x < w; x += s) {
         const m = `${n(x + s / 2)} ${n(y + s / 2)}`, [l, r, t, b] = [n(x), n(x + s), n(y), n(y + s)];
         if (d.next() < 0.14) spot += `M${l} ${t}H${r}L${m}Z`;
         else light += `M${l} ${t}H${r}L${m}Z`;
         mid += `M${r} ${t}V${b}L${m}Z`;
         dark += `M${l} ${b}H${r}L${m}Z`;
      }
   }
   return `<path d="${mid}" fill="${c.ink}" opacity=".45"/><path d="${dark}" fill="${c.ink}"/><path d="${light}" fill="${c.ink}" opacity=".14"/><path d="${spot}" fill="${c.spot}"/>`;
};

/** A chessboard on water. */
const chess: Draw = (w, h, c, d) => {
   const s = d.between(30, 42), a = s * d.between(0.35, 0.6), l = d.between(60, 110), p = d.between(0, 6);
   const at = (i: number, j: number) => {
      const x = i * s, y = j * s;
      return `${n(x + a * Math.sin(y / l + p))} ${n(y + a * Math.sin(x / l + p * 2))}`;
   };
   let ink = "", spot = "";
   for (let j = -2; j * s < h + s; j++) {
      for (let i = -2; i * s < w + s; i++) {
         if ((i + j) % 2) continue;
         const cell = `M${at(i, j)}L${at(i + 1, j)} ${at(i + 1, j + 1)} ${at(i, j + 1)}Z`;
         if (d.next() < 0.1) spot += cell; else ink += cell;
      }
   }
   return `<path d="${ink}" fill="${c.ink}"/><path d="${spot}" fill="${c.spot}"/>`;
};

/** Cables: quarter circles turned at random, which always join up. */
const cables: Draw = (w, h, c, d) => {
   const s = d.between(46, 62), half = n(s / 2);
   let path = "", knobs = "";
   for (let y = 0; y < h; y += s) {
      for (let x = 0; x < w; x += s) {
         const [l, r, t, b, mx, my] = [n(x), n(x + s), n(y), n(y + s), n(x + s / 2), n(y + s / 2)];
         path += d.next() < 0.5
            ? `M${mx} ${t}A${half} ${half} 0 0 1 ${l} ${my}M${r} ${my}A${half} ${half} 0 0 0 ${mx} ${b}`
            : `M${mx} ${t}A${half} ${half} 0 0 0 ${r} ${my}M${l} ${my}A${half} ${half} 0 0 1 ${mx} ${b}`;
         if (d.next() < 0.12) knobs += `<circle cx="${l}" cy="${t}" r="${n(s * 0.17)}"/>`;
      }
   }
   return `<g fill="none"><path d="${path}" stroke="${c.ink}" stroke-width="${n(s * 0.4)}"/><path d="${path}" stroke="${c.paper}" stroke-width="${n(s * 0.1)}"/></g><g fill="${c.spot}">${knobs}</g>`;
};

/** A recording, one track under another. */
const tape: Draw = (w, h, c, d) => {
   const track = 46, bar = 9;
   let ink = "", spot = "";
   for (let y = track / 2, k = 0; y < h + track; y += track, k++) {
      const [l, l2, p] = [d.between(24, 60), d.between(9, 18), d.between(0, 6)];
      let path = "";
      for (let x = 4; x < w; x += bar) {
         const loud = Math.abs(Math.sin(x / l + p)) * 0.65 + Math.abs(Math.sin(x / l2 + p * 3)) * 0.35;
         const half = 3 + loud * (track * 0.47 - 3);
         path += `M${n(x)} ${n(y - half)}V${n(y + half)}`;
      }
      if (k % 4 === 2) spot += path; else ink += path;
   }
   return `<g stroke-width="5"><path d="${ink}" stroke="${c.ink}"/><path d="${spot}" stroke="${c.spot}"/></g>`;
};

/** Zigzags of growing weight. */
const zigzag: Draw = (w, h, c, d) => {
   const s = d.between(28, 48), gap = d.between(24, 32);
   let out = "";
   for (let y = -s, i = 0; y < h + s; y += gap, i++) {
      let path = `M${-s} ${n(y)}`;
      for (let x = 0, up = true; x < w + s * 2; x += s, up = !up) path += `L${n(x)} ${n(up ? y + s * 0.8 : y)}`;
      out += `<path d="${path}" stroke="${i % 5 === 2 ? c.spot : c.ink}" stroke-width="${n(4 + ((i % 5) / 4) * gap * 0.45)}"/>`;
   }
   return `<g fill="none">${out}</g>`;
};

const DRAWS: Draw[] = [waves, records, rays, halftone, foam, chess, cables, tape, zigzag];

export interface Art { draw: number; inks: number }

/** Names that are on the page together get different prints: a taken one goes to the next free. */
export function artFor(names: string[]): Map<string, Art> {
   const out = new Map<string, Art>(), draws = new Set<number>(), inks = new Set<number>();
   const free = (taken: Set<number>, from: number, count: number) => {
      if (taken.size >= count) taken.clear();
      let i = from % count;
      while (taken.has(i)) i = (i + 1) % count;
      taken.add(i);
      return i;
   };
   for (const name of [...new Set(names)].sort()) {
      const h = hash(name);
      out.set(name, { draw: free(draws, h, DRAWS.length), inks: free(inks, h >>> 8, INKS.length) });
   }
   return out;
}

export const artUrl = (name: string, art: Art, w: number, h: number) =>
   `/api/block-art?${new URLSearchParams({ name, draw: String(art.draw), inks: String(art.inks), w: String(Math.round(w)), h: String(Math.round(h)) })}`;

export function blockArt(name: string, art: Art, w: number, h: number): string {
   const c = INKS[art.inks] ?? INKS[0], draw = DRAWS[art.draw] ?? DRAWS[0];
   return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice"><rect width="${w}" height="${h}" fill="${c.paper}"/>${draw(w, h, c, dice(hash(name)))}</svg>`;
}
