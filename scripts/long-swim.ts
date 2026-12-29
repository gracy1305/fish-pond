/**
 * Watches the koi for a long time without drawing them.
 * Run: npm run test:swim            (or: npm run test:swim -- 1,2,3 phone)
 * Koi take turns under the lily pads all the while. Add "words" for the first screen, with everything that is written on it,
 * or "things" for the little things to do.
 */
import first from "./first-screen.json";
import { seeded } from "../lib/pond/random";
import { padsIn } from "../lib/pond/floating";
import { FISH, lineUp, roomFor, School } from "../lib/pond/school";
import { Turns } from "../lib/pond/turns";
import { COLUMNS } from "../lib/pond/swim";

const MINUTES = 10;
const HZ = 60;
const EVERY = 6; // look ten times a second
const seeds = (process.argv[2] ?? "1,2,3,4,5,6").split(",").map(Number);
const things = process.argv.includes("things");
const written = things || process.argv.includes("words");
/** The question, its answers and the four golden words; or the way back and the six little things. In pixels, as the page lays them out: left, top, width, height. */
const FIRST: Record<string, number[][]> = first;
/** What people might have left. */
const LEFT = ["ogon", "tancho", "tancho", "kohaku", "showa", "ogon", "asagi", "platinum", "shusui", "bekko", "sanke", "hi-utsuri", "kohaku"];
const KOI = LEFT.map((art) => ({ art, color: "natural" }));
const verbose = process.argv.includes("-v");

const only = process.argv[3];
const screens = [
  { name: "laptop", width: 1440, height: 820 },
  { name: "desktop", width: 1920, height: 950 },
  { name: "huge", width: 2560, height: 1300 },
  { name: "tablet", width: 1024, height: 768 },
  { name: "phone", width: 390, height: 844 },
  { name: "small-phone", width: 360, height: 640 },
].filter((s) => !only || only.startsWith("-") || s.name === only);
const visits = ["alone", "visited"] as const;

let failed = false;
for (const { name, width, height } of screens) {
  const { area, count: own } = roomFor(width, height);
  const count = own;
  const aspect = width / height;
  for (const visit of visits) {
    const total = { looks: 0, out: 0, worstOut: 0, bunch: 0, longBunch: 0, stacked: 0, longStacked: 0, stuck: 0, circles: 0, fold: 0, settle: 0, crossings: 0, middle: 0, resting: 0, near: 0, visitLooks: 0, clipped: 0, dizzy: 0, lingering: 0, turns: 0, double: 0, dived: 0, onWords: 0 };
    const perFish = Array.from({ length: count }, () => ({ out: 0, middle: 0, cross: 0 }));
    for (const seed of seeds) {
      const halfW = Math.sqrt(area * aspect) / 2;
      const halfH = halfW / aspect;
      const random = seeded(seed);
      const school = new School(lineUp(own, KOI), random);
      school.setBounds(halfW, halfH);
      const turns = new Turns(school, () => padsIn(halfW, halfH), () => true);
      turns.seed = seed;
      turns.resize(halfW, halfH);
      turns.welcome(KOI, true);
      if (written) {
        const u = (2 * halfW) / width;
        const texts = FIRST[things ? `${name}-things` : name].map(([x, y, w, h], i) => ({ x: (x + w / 2) * u - halfW, y: halfH - (y + h / 2) * u, halfWidth: (w / 2) * u, halfHeight: (h / 2) * u, seen: true, alone: name.endsWith("phone") && i >= (things ? 1 : 4) }));
        school.keep.set(texts, { x: halfW, y: halfH });
      }
      const chance = seeded(seed + 999);
      const anchors = school.koi.map((k) => ({ x: k.x, y: k.y, since: 0 }));
      const wound = school.koi.map(() => 0);
      const inside = school.koi.map(() => false);
      const stacked = new Map<string, number>();
      let bunched = 0;
      let tapAt = -1;
      const change = school.onChange;
      school.onChange = (i) => {
        change(i);
        total.turns++;
      };
      let visitor: { x: number; y: number } | null = null;
      for (let i = 0; i < MINUTES * 60 * HZ; i++) {
        const t = i / HZ;
        if (visit === "visited") {
          // Someone comes for 25 seconds of every 45, moves now and then, and taps once a minute.
          if (i % (45 * HZ) === 0) visitor = { x: (chance() * 1.4 - 0.7) * halfW, y: (chance() * 1.4 - 0.7) * halfH };
          if (i % (45 * HZ) === 25 * HZ) visitor = null;
          school.visitor = visitor;
          if (i % (60 * HZ) === 40 * HZ) {
            const k = school.koi[Math.floor(chance() * count)];
            school.startle(k.x + chance() - 0.5, k.y + chance() - 0.5);
            tapAt = t;
          }
        }
        school.update(1 / HZ);
        turns.update(1 / HZ, true);
        const kinds = school.fish.map((f) => f.art);
        if (["ogon", "showa"].some((art) => kinds.filter((k) => k === art).length > 1)) total.double++;
        for (const [n, k] of school.koi.entries()) {
          if (k.turning * wound[n] < 0 && Math.abs(k.turning) > 0.05) wound[n] = 0;
          wound[n] += k.turning / HZ;
          total.circles = Math.max(total.circles, Math.abs(wound[n]) / (Math.PI * 2));
        }
        if (tapAt >= 0 && school.koi.every((k) => k.speed < 1.25 * k.pace) && t - tapAt > 0.8) {
          total.settle = Math.max(total.settle, t - tapAt);
          tapAt = -1;
        }
        if (i % EVERY || t < 8) continue;
        total.looks++;
        const middles = school.koi.map((k) => ({
          x: k.x - Math.cos(k.heading) * k.length * 0.15,
          y: k.y - Math.sin(k.heading) * k.length * 0.15,
        }));
        for (const [n, k] of school.koi.entries()) {
          if (k.dive > 0.6) total.dived++;
          else if (k.sunk < 0.5 && school.keep.texts.some((w) => k.dive < (w.alone ? 0.3 : 0.5) && k.over(w, -0.1))) total.onWords++;
          // Out of sight under a pad, it is nowhere in particular.
          if (k.sunk > 0.6) {
            anchors[n] = { x: k.x, y: k.y, since: t };
            wound[n] = 0;
            continue;
          }
          k.pose();
          let over = 0;
          for (let c = 0; c <= COLUMNS; c += 2) {
            const x = k.spine[c * 3];
            const y = k.spine[c * 3 + 1];
            const a = k.spine[c * 3 + 2];
            const wide = c / COLUMNS > 0.25 && c / COLUMNS < 0.6 ? 0.17 * k.length : 0.03 * k.length;
            over = Math.max(over, Math.abs(x) + Math.abs(Math.sin(a)) * wide - halfW, Math.abs(y) + Math.abs(Math.cos(a)) * wide - halfH);
            if (c >= 2) {
              const turn = Math.abs(a - k.spine[(c - 2) * 3 + 2]) / ((2 * 1.1026) / COLUMNS);
              total.fold = Math.max(total.fold, turn);
            }
          }
          if (over > 0) {
            total.out++;
            perFish[n].out++;
            if (over > 0.05 * k.length) total.clipped++;
            total.worstOut = Math.max(total.worstOut, over / k.length);
          }
          const now = Math.hypot(k.x / halfW, k.y / halfH) < 0.42;
          if (now) {
            total.middle++;
            perFish[n].middle++;
            if (!inside[n]) {
              total.crossings++;
              perFish[n].cross++;
            }
          }
          inside[n] = now;
          if (Math.abs(wound[n]) > Math.PI * 4) total.dizzy++;
          if (k.speed < 0.25 * k.pace) total.resting++;
          const anchor = anchors[n];
          if (Math.hypot(k.x - anchor.x, k.y - anchor.y) > 1) anchors[n] = { x: k.x, y: k.y, since: t };
          else total.stuck = Math.max(total.stuck, t - anchor.since);
          if (visitor) {
            total.visitLooks++;
            if (Math.hypot(k.x - visitor.x, k.y - visitor.y) < 3.2) total.near++;
          }
        }
        // Bunched: three koi within a small patch. Stacked: one lying along another.
        let crowd = false;
        for (let a = 0; a < count; a++) {
          let close = 0;
          for (let b = 0; b < count; b++) {
            if (a === b || Math.max(school.koi[a].sunk, school.koi[b].sunk, school.koi[a].dive, school.koi[b].dive) > 0.6) continue;
            const d = Math.hypot(middles[a].x - middles[b].x, middles[a].y - middles[b].y);
            if (d < 1.7) close++;
            if (b > a) {
              const key = `${a}-${b}`;
              const L = (school.koi[a].length + school.koi[b].length) / 2;
              const along = Math.abs(Math.cos(school.koi[a].heading - school.koi[b].heading)) > 0.85;
              if (d < 0.25 * L && along) {
                if (!stacked.has(key)) stacked.set(key, t);
                total.stacked++;
                if (t - (stacked.get(key) as number) > 4) total.lingering++;
                total.longStacked = Math.max(total.longStacked, t - (stacked.get(key) as number));
              } else stacked.delete(key);
            }
          }
          if (close >= 2) crowd = true;
        }
        bunched = crowd ? bunched + EVERY / HZ : 0;
        if (crowd) total.bunch++;
        total.longBunch = Math.max(total.longBunch, bunched);
      }
    }
    const each = total.looks * count;
    const percent = (v: number, of: number) => `${((100 * v) / of).toFixed(1)}%`;
    const minutes = (total.looks * EVERY) / HZ / 60;
    const problems = [
      total.clipped / each > 0.01 && "leaves the screen",
      total.longBunch > 10 && "bunches up",
      // Rare long moments are natural; what matters is that they stay rare.
      (total.longStacked > 12 || total.lingering / total.looks > 0.01) && "lies on another",
      total.stuck > (visit === "alone" ? 22 : 30) && "gets stuck",
      (total.circles > 5 || total.dizzy / each > 0.02) && "circles",
      total.settle > 6 && "settles slowly",
      total.turns / seeds.length < (MINUTES * 60) / 90 && "does not take turns",
      total.double > 0 && "two Ogon or Showa at once",
      total.onWords / each > 0.002 && "swims over words",
    ].filter(Boolean);
    failed ||= problems.length > 0;
    console.log(
      `${name} ${visit} (${count} koi, ${Math.round(minutes)} min): ${problems.length ? `PROBLEM: ${problems.join(", ")}` : "ok"}\n` +
        `  edge touched ${percent(total.out, each)}, clearly cut off ${percent(total.clipped, each)}, worst ${total.worstOut.toFixed(2)} of its length\n` +
        `  in the middle ${percent(total.middle, each)}, crossings per koi per minute ${(total.crossings / count / minutes).toFixed(1)}\n` +
        `  three close ${percent(total.bunch, total.looks)}, longest ${total.longBunch.toFixed(1)} s; lying along another ${percent(total.stacked, total.looks)}, over 4 s ${percent(total.lingering, total.looks)}, longest ${total.longStacked.toFixed(1)} s\n` +
        `  longest in one place ${total.stuck.toFixed(0)} s, resting ${percent(total.resting, each)}, past two circles one way ${percent(total.dizzy, each)}, most ${total.circles.toFixed(1)}, sharpest bend ${total.fold.toFixed(2)}` +
        `\n  koi that changed places per minute ${(total.turns / minutes).toFixed(2)}` +
        (written ? `, over the words ${percent(total.onWords, each)}, gone deep to pass them ${percent(total.dived, each)}` : "") +
        (visit === "visited" ? `\n  near the visitor ${percent(total.near, total.visitLooks)}, slowest to settle after a tap ${total.settle.toFixed(1)} s` : ""),
    );
    if (verbose) console.log(perFish.map((p, n) => `    ${FISH[n].art}: edge ${percent(p.out, total.looks)} middle ${percent(p.middle, total.looks)} crossings/min ${(p.cross / minutes).toFixed(1)}`).join("\n"));
  }
}
process.exit(failed ? 1 : 0);
