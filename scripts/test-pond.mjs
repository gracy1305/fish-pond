// Tests the shared pond from outside, against a pretend Supabase on this computer.
// Run: npm run build, then npm run test:pond   (needs Postgres, and POSTGREST=/path/to/postgrest)
// "npm run test:pond -- serve" leaves it running, with a few koi in it, to try in a browser.
import { spawn } from "node:child_process";
import { pretendSupabase } from "./pretend-supabase.mjs";

const PORT = Number(process.env.PORT ?? 3111);
const pond = await pretendSupabase({ port: Number(process.env.DB_PORT ?? 54321) });
const site = `http://127.0.0.1:${PORT}`;
const start = async (port, env) => {
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "pipe"] });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://127.0.0.1:${port}/icon.png`).then(() => true, () => false)) return child;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("The site did not start. Has it been built?");
};
const env = { SUPABASE_URL: pond.url, SUPABASE_SECRET_KEY: pond.keys.secret };
const server = await start(PORT, env);
let log = "";
server.stderr.on("data", (d) => (log += d));
const finish = async (code) => {
  server.kill();
  await pond.stop();
  process.exit(code);
};

if (process.argv.includes("serve")) {
  pond.sql("insert into public.koi (koi, quote) select k, q from unnest(array['shusui','platinum','bekko','asagi','hi-utsuri','sanke','tancho','ogon']) with ordinality as t(k, q)");
  console.log(`ready ${site}`);
  // One command a line: down, slow, ok, or SQL.
  process.stdin.on("data", (d) => {
    const text = String(d).trim();
    if (["down", "slow", "ok"].includes(text)) pond.door.mood = text;
    else if (text) try { console.log(pond.sql(text)); } catch (e) { console.log(e.message); }
  });
  process.on("SIGTERM", () => finish(0));
  process.on("SIGINT", () => finish(0));
} else {
  let failed = 0;
  const is = (what, ok, got) => {
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : `: ${JSON.stringify(got)}`}`);
  };
  let address = 0;
  /** Someone with their own browser and their own connection. */
  const visitor = (from = `203.0.113.${++address}`) => {
    let cookie = "";
    return {
      async post(path, body, headers = {}) {
        const reply = await fetch(`${site}/api/${path}`, { method: "POST", headers: { "content-type": "application/json", "x-real-ip": from, ...(cookie && { cookie }), ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
        const set = reply.headers.get("set-cookie");
        if (set) cookie = set.split(";")[0];
        return { status: reply.status, set, ...(await reply.json()) };
      },
      clear: () => (cookie = ""),
      get cookie() { return cookie; },
      set cookie(c) { cookie = c; },
    };
  };
  const next = (v, more = {}) => v.post("letter", { found: [], not: [], seen: [], want: 1, ...more });
  const count = (where = "true") => Number(pond.sql(`select count(*) from public.koi where ${where}`));
  try {
    const a = visitor();
    const b = visitor();
    is("an empty pond has no letters, and says so quietly", (await next(a)).letters?.length === 0);
    is("an empty pond has no koi", (await (await fetch(`${site}/api/pond`)).json()).koi.length === 0);

    // Leaving, and what is kept.
    const mine = await a.post("leave", { koi: "asagi", quote: 3 });
    is("a koi can be left", mine.status === 200 && !!mine.id, mine);
    is("only which koi, which quote and when", pond.sql("select koi, quote, left_at > now() - interval '1 minute', delivered, held_until is null, hidden from public.koi") === "asagi|3|t|0|t|f");
    const today = pond.sql("select code from public.today");
    is("the address is nowhere to be found", !today.includes("203.0.113") && !JSON.stringify(mine).includes("203.0.113") && today.length === 43, today);
    is("its note holds a date, a number and a signature", /^fish-pond-today=\d{4}-\d\d-\d\d\.1\.[\w-]{43}; Path=\/api; Max-Age=86400; HttpOnly; SameSite=Strict$/.test(mine.set), mine.set);

    // Never their own, and the ones found least first.
    is("nobody gets their own", (await next(a, { not: [mine.id] })).letters.length === 0);
    const got = (await next(b)).letters[0];
    is("someone else finds it, with its quote", got?.id === mine.id && got.koi === "asagi" && got.quote === 3, got);
    await next(b, { found: [got.id], not: [got.id] });
    is("an opened letter is counted once", (await next(b, { found: [got.id], not: [got.id] })) && count("delivered = 1") === 1);
    for (const koi of ["showa", "bekko", "ogon"]) await b.post("leave", { koi, quote: 5 });
    const order = [];
    for (let i = 0; i < 4; i++) {
      const v = visitor();
      const { letters } = await next(v);
      order.push(letters[0].koi);
      await next(v, { found: [letters[0].id], not: [letters[0].id] });
      pond.sql("update public.koi set held_until = null");
    }
    is("every koi is found before one is found again", new Set(order.slice(0, 3)).size === 3 && !order.slice(0, 3).includes("asagi"), order);
    is("a made-up letter changes nothing", (await next(b, { found: ["00000000-0000-4000-8000-000000000000"] })).status === 200);

    // Two at once.
    pond.sql("truncate public.koi; insert into public.koi (koi, quote) select 'sanke', q from generate_series(1, 10) q");
    const two = await Promise.all([next(visitor()), next(visitor())]);
    is("two at once get different koi", two[0].letters[0]?.id && two[0].letters[0].id !== two[1].letters[0]?.id, two);
    pond.sql("update public.koi set held_until = null");
    const many = (await Promise.all(Array.from({ length: 10 }, () => next(visitor())))).map((r) => r.letters[0]?.id);
    is("ten at once get ten different koi", new Set(many.filter(Boolean)).size === 10, many);
    const unread = (await next(visitor(), { seen: [1, 2, 3, 4, 5, 6, 7, 8, 9] })).letters[0];
    is("among equals, a quote they have not read", unread?.quote === 10, unread);
    const both = await Promise.all([visitor().post("leave", { koi: "kohaku", quote: 1 }), visitor().post("leave", { koi: "kohaku", quote: 1 })]);
    is("two can leave a koi at once", both.every((r) => r.id) && both[0].id !== both[1].id, both);

    // The daily limit.
    const c = visitor();
    const five = [];
    for (let i = 0; i < 6; i++) five.push(await c.post("leave", { koi: "tancho", quote: 2 }));
    is("five a day, then no more", five.slice(0, 5).every((r) => r.id) && five[4].full && !five[3].full && five[5].status === 429 && five[5].full, five.map((r) => r.status));
    is("and the page knows before they choose", (await next(c)).full === true && (await next(visitor())).full === false);
    c.cookie = c.cookie.replace(/\.5\./, ".1.");
    is("a changed note counts for nothing", (await next(c)).full === false);
    const same = "198.51.100.7";
    const burst = await Promise.all(Array.from({ length: 30 }, () => visitor(same).post("leave", { koi: "tancho", quote: 2 })));
    is("one connection may leave twenty, even all at once", burst.filter((r) => r.id).length === 20 && burst.filter((r) => r.status === 429).length === 10, burst.map((r) => r.status));
    is("others still can", !!(await visitor().post("leave", { koi: "tancho", quote: 2 })).id);
    pond.sql("update public.today set day = day - 1");
    is("tomorrow they can again", !!(await visitor(same).post("leave", { koi: "tancho", quote: 2 })).id);
    is("and yesterday's codes are gone", pond.sql("select count(*) from public.today") === "1");

    // Anything that is not ours.
    const before = count();
    const d = visitor();
    const wrong = [
      { koi: "shark", quote: 1 }, { koi: "kohaku", quote: 15 }, { koi: "kohaku", quote: 0 }, { koi: "kohaku", quote: "1" }, { koi: "kohaku", quote: 1.5 },
      { koi: "Kohaku", quote: 1 }, { koi: ["kohaku"], quote: 1 }, { koi: "kohaku" }, { quote: 1 }, {}, [], null, 7, "{", "", { koi: "kohaku", quote: 1, name: "someone" },
      { koi: "kohaku'; drop table koi; --", quote: 1 }, { koi: "constructor", quote: 1 }, { koi: "kohaku", quote: 1, message: "x".repeat(20000) },
    ];
    const answers = await Promise.all(wrong.map((w) => d.post("leave", w)));
    is("anything else is refused", answers.every((r) => r.status === 400), answers.map((r) => r.status));
    const odd = [{ found: ["x"] }, { not: "all" }, { seen: [99] }, { want: 50 }, { want: "1" }, { mood: "heavy" }, { not: Array(201).fill("00000000-0000-4000-8000-000000000000") }];
    const refused = await Promise.all(odd.map((o) => next(d, o)));
    is("also when asking for letters", refused.every((r) => r.status === 400), refused.map((r) => r.status));
    is("and from another website", (await d.post("leave", { koi: "kohaku", quote: 1 }, { "sec-fetch-site": "cross-site" })).status === 400);
    is("none of it reached the pond", count() === before);
    const refuses = (text) => { try { pond.sql(text); return false; } catch { return true; } };
    is("the database itself refuses them too", refuses("insert into public.koi (koi, quote) values ('shark', 1)") && refuses("insert into public.koi (koi, quote) values ('kohaku', 15)"));

    // Straight at the database, as a stranger would.
    const straight = async (method, path, key, body) => (await fetch(`${pond.url}/rest/v1/${path}`, { method, headers: { ...(key && { apikey: key }), "content-type": "application/json" }, body })).status;
    const doors = await Promise.all([
      ...["koi", "pond", "today"].flatMap((t) => [
        straight("GET", t, pond.keys.publishable), straight("DELETE", `${t}?${t === "today" ? "code=neq.x" : "id=not.is.null"}`, pond.keys.publishable),
        straight("POST", t, pond.keys.publishable, "{}"), straight("PATCH", t, pond.keys.publishable, "{}"), straight("GET", t),
      ]),
      straight("POST", "rpc/leave_koi", pond.keys.publishable, JSON.stringify({ p_koi: "kohaku", p_quote: 1, p_code: "x", p_most: 99 })),
      straight("POST", "rpc/next_letters", pond.keys.publishable, JSON.stringify({ p_not: [], p_seen: [], p_found: [], p_want: 1 })),
      straight("POST", "rpc/swimming_koi", pond.keys.publishable, JSON.stringify({ p_want: 1 })),
    ]);
    is("nobody can read, add, change or delete directly", doors.every((s) => s === 401 || s === 403), doors);
    is("even the server's key can only use the three functions", (await straight("GET", "koi", pond.keys.secret)) === 403);
    is("nothing was lost", count() === before);

    // Looking after it.
    pond.sql("truncate public.koi; insert into public.koi (koi, quote) values ('ogon', 1), ('showa', 2)");
    pond.sql("update public.koi set hidden = true where koi = 'ogon'");
    const seen = await Promise.all([next(visitor(), { want: 3 }), next(visitor(), { want: 3 })]);
    is("a hidden koi is never found", seen.flatMap((s) => s.letters).every((l) => l.koi === "showa"), seen);
    is("and does not swim", pond.sql("select public.swimming_koi(40)") === '["showa"]');
    pond.sql("update public.pond set new_koi_welcome = false");
    const paused = await visitor().post("leave", { koi: "asagi", quote: 1 });
    is("while paused, no new koi come in", paused.later === true && count() === 2, paused);
    is("but letters still go out", (await next(visitor())).letters.length === 1);
    pond.sql("update public.pond set new_koi_welcome = true");
    pond.setup();
    is("running setup.sql again loses nothing", count() === 2 && count("hidden") === 1);

    // No connection.
    for (const mood of ["down", "slow"]) {
      pond.door.mood = mood;
      const t = Date.now();
      const [letters, left] = await Promise.all([next(visitor()), visitor().post("leave", { koi: "asagi", quote: 1 })]);
      is(`database ${mood}: a calm answer in ${((Date.now() - t) / 1000).toFixed(1)} s`, letters.status === 200 && letters.letters === null && left.later === true && Date.now() - t < 4000, { letters, left });
    }
    pond.door.mood = "ok";
    is("and it works again afterwards", (await next(visitor())).letters.length === 1);
    const bare = await start(PORT + 1, { SUPABASE_URL: "", SUPABASE_SECRET_KEY: "" });
    const alone = await (await fetch(`http://127.0.0.1:${PORT + 1}/api/pond`)).json();
    bare.kill();
    is("with no database at all, still a calm answer", alone.koi.length === 0);

    // Keys stay on the server.
    const page = await (await fetch(site)).text();
    const scripts = await Promise.all([...new Set(page.match(/\/_next\/static\/[^"\\]+\.js/g))].map(async (s) => (await fetch(site + s)).text()));
    const all = [page, ...scripts].join("");
    is("no key or database address in anything a visitor downloads", !all.includes("SUPABASE") && !all.includes("sb_secret") && !all.includes(pond.url));
    is("the server's log holds no key and no address", !log.includes(pond.keys.secret) && !/203\.0\.113|198\.51\.100/.test(log), log);
  } catch (error) {
    failed++;
    console.log("FAIL", error);
  }
  console.log(failed ? `${failed} failed` : "all passed");
  await finish(failed ? 1 : 0);
}
