// Tests the shared pond from outside, against a pretend Supabase on this computer.
// Run: npm run build, then npm run test:pond   (needs Postgres, and POSTGREST=/path/to/postgrest)
// "npm run test:pond -- serve" leaves it running, with a few koi in it, to try in a browser.
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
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
  pond.sql("insert into public.koi (koi, quote, state) select k, q, 'shown' from unnest(array['shusui','platinum','bekko','asagi','hi-utsuri','sanke']) with ordinality as t(k, q)");
  pond.sql(`insert into public.koi (koi, color, subject, note, state) values
    ('kohaku', 'indigo', 'tired', 'you got through today. that counts.', 'shown'),
    ('platinum', 'blush-pink', 'missing', 'i still set out two cups sometimes. it gets softer.', 'shown'),
    ('asagi', 'gold', 'good-day', 'the bakery kept the last one for me!', 'shown'),
    ('ogon', 'natural', 'tired', 'NOT READ YET', 'waiting')`);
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
  /** A subject's list, as the page asks for it. */
  const list = async (v, about, more = {}) => (await v.post("letters", { about, not: [], read: [], ...more })).letters;
  /** A koi with one of our quotes, or, given a text, with a note. */
  const koi = (art, quote = 1, more = {}) => ({ koi: art, color: "natural", subject: null, quote, note: null, ...more });
  const noted = (note, more = {}) => koi("kohaku", null, { note, ...more });
  const swimming = async () => JSON.parse(pond.sql("select public.swimming_koi(60)"));
  const count = (where = "true") => Number(pond.sql(`select count(*) from public.koi where ${where}`));
  try {
    const a = visitor();
    const b = visitor();
    is("an empty pond has no letters, and says so quietly", (await next(a)).letters?.length === 0);
    is("an empty pond has no koi", (await (await fetch(`${site}/api/pond`)).json()).koi.length === 0);

    // Leaving, and what is kept.
    const mine = await a.post("leave", koi("asagi", 4));
    is("a koi can be left", mine.status === 200 && !!mine.id, mine);
    is("only which koi, its color, which quote and when; no approval needed", pond.sql("select koi, color, quote, note is null, subject is null, left_at > now() - interval '1 minute', delivered, held_until is null, state from public.koi") === "asagi|natural|4|t|t|t|0|t|shown");
    is("nothing else is kept about a koi", pond.sql("select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_name = 'koi'") === "color,delivered,held_until,id,koi,left_at,note,quote,state,subject");
    const today = pond.sql("select code from public.today");
    is("the address is nowhere to be found", !today.includes("203.0.113") && !JSON.stringify(mine).includes("203.0.113") && today.length === 43, today);
    is("its note holds a date, a number and a signature", /^fish-pond-today=\d{4}-\d\d-\d\d\.1\.[\w-]{43}; Path=\/api; Max-Age=86400; HttpOnly; SameSite=Strict$/.test(mine.set), mine.set);

    // Never their own, and the ones found least first.
    is("nobody gets their own", (await next(a, { not: [mine.id] })).letters.length === 0);
    const got = (await next(b)).letters[0];
    is("someone else finds it, with its quote", got?.id === mine.id && got.koi === "asagi" && got.quote === 4, got);
    await next(b, { found: [got.id], not: [got.id] });
    is("an opened letter is counted once", (await next(b, { found: [got.id], not: [got.id] })) && count("delivered = 1") === 1);
    for (const art of ["showa", "bekko", "ogon"]) await b.post("leave", koi(art, 6));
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
    pond.sql("truncate public.koi; insert into public.koi (koi, quote, state) select 'sanke', q, 'shown' from unnest('{1,4,6,7,8,9,10,13,14,1}'::int[]) q");
    const two = await Promise.all([next(visitor()), next(visitor())]);
    is("two at once get different koi", two[0].letters[0]?.id && two[0].letters[0].id !== two[1].letters[0]?.id, two);
    pond.sql("update public.koi set held_until = null");
    const many = (await Promise.all(Array.from({ length: 10 }, () => next(visitor())))).map((r) => r.letters[0]?.id);
    is("ten at once get ten different koi", new Set(many.filter(Boolean)).size === 10, many);
    const unread = (await next(visitor(), { seen: [1, 4, 6, 7, 8, 9, 10, 13] })).letters[0];
    is("among equals, a quote they have not read", unread?.quote === 14, unread);
    const both = await Promise.all([visitor().post("leave", koi("kohaku", 1)), visitor().post("leave", koi("kohaku", 1))]);
    is("two can leave a koi at once", both.every((r) => r.id) && both[0].id !== both[1].id, both);

    // The daily limit.
    const c = visitor();
    const five = [];
    for (let i = 0; i < 6; i++) five.push(await c.post("leave", koi("tancho", 1)));
    is("five a day, then no more", five.slice(0, 5).every((r) => r.id) && five[4].full && !five[3].full && five[5].status === 429 && five[5].full, five.map((r) => r.status));
    is("and the page knows before they choose", (await next(c)).full === true && (await next(visitor())).full === false);
    c.cookie = c.cookie.replace(/\.5\./, ".1.");
    is("a changed note counts for nothing", (await next(c)).full === false);
    const same = "198.51.100.7";
    const burst = await Promise.all(Array.from({ length: 30 }, () => visitor(same).post("leave", koi("tancho", 1))));
    is("one connection may leave twenty, even all at once", burst.filter((r) => r.id).length === 20 && burst.filter((r) => r.status === 429).length === 10, burst.map((r) => r.status));
    is("others still can", !!(await visitor().post("leave", koi("tancho", 1))).id);
    pond.sql("update public.today set day = day - 1");
    is("tomorrow they can again", !!(await visitor(same).post("leave", koi("tancho", 1))).id);
    is("and yesterday's codes are gone", pond.sql("select count(*) from public.today") === "1");

    // Anything that is not ours.
    const before = count();
    const d = visitor();
    const wrong = [
      koi("shark"), koi("kohaku", 26), koi("kohaku", 0), koi("kohaku", 5), koi("kohaku", "1"), koi("kohaku", 1.5), koi("Kohaku"), koi(["kohaku"]), koi("constructor"), koi("kohaku'; drop table koi; --"),
      koi("kohaku", 1, { color: "neon" }), koi("kohaku", 1, { color: null }), koi("kohaku", 1, { subject: "everyone" }), koi("kohaku", 1, { subject: 3 }),
      koi("kohaku", 1, { note: "both" }), koi("kohaku", null), noted(""), noted("  \u200b\n "), noted("x".repeat(201)), noted(["a"]), noted({ text: "a" }), noted(7),
      { koi: "kohaku", quote: 1 }, {}, [], null, 7, "{", "", koi("kohaku", 1, { name: "someone" }), koi("kohaku", 1, { state: "shown" }), noted("hello", { state: "shown" }), koi("kohaku", 1, { message: "x".repeat(20000) }),
    ];
    const answers = await Promise.all(wrong.map((w) => d.post("leave", w)));
    is("anything else is refused", answers.every((r) => r.status === 400), answers.map((r) => r.status));
    const odd = [{ found: ["x"] }, { not: "all" }, { seen: [99] }, { want: 50 }, { want: "1" }, { mood: "heavy" }, { about: "tired" }, { about: null }, { want: undefined }, { not: Array(201).fill("00000000-0000-4000-8000-000000000000") }];
    const refused = await Promise.all(odd.map((o) => next(d, o)));
    const strange = await Promise.all([d.post("found", {}), d.post("found", { ids: ["x"] }), d.post("found", { ids: Array(21).fill("00000000-0000-4000-8000-000000000000") }), d.post("report", {}), d.post("letters", {}), ...[{ about: "everyone" }, { about: null }, { about: 1 }, { not: "all" }, { read: ["x"] }, { read: Array(201).fill("00000000-0000-4000-8000-000000000000") }, { want: 5 }].map((o) => d.post("letters", { about: "tired", not: [], read: [], ...o })), d.post("read", {}), d.post("read", { ids: ["x"] }), d.post("read", { ids: Array(21).fill("00000000-0000-4000-8000-000000000000") }), d.post("report", { id: "x" }), d.post("report", { id: null }), d.post("report", { id: "00000000-0000-4000-8000-000000000000", why: "x" })]);
    is("and when asking who found them, or reporting", strange.every((r) => r.status === 400), strange.map((r) => r.status));
    is("also when asking for letters", refused.every((r) => r.status === 400), refused.map((r) => r.status));
    is("and from another website", (await d.post("leave", koi("kohaku", 1), { "sec-fetch-site": "cross-site" })).status === 400);
    is("none of it reached the pond", count() === before);
    const refuses = (text) => { try { pond.sql(text); return false; } catch { return true; } };
    is("the database itself refuses them too", ["('shark', 1, null, 'natural', null)", "('kohaku', 26, null, 'natural', null)", "('kohaku', 1, 'both', 'natural', null)", "('kohaku', null, null, 'natural', null)", "('kohaku', null, '', 'natural', null)", "('kohaku', null, repeat('x', 201), 'natural', null)", "('kohaku', 1, null, 'neon', null)", "('kohaku', 1, null, 'natural', 'everyone')"].every((v) => refuses(`insert into public.koi (koi, quote, note, color, subject) values ${v}`)));

    // Straight at the database, as a stranger would.
    const straight = async (method, path, key, body) => (await fetch(`${pond.url}/rest/v1/${path}`, { method, headers: { ...(key && { apikey: key }), "content-type": "application/json" }, body })).status;
    const doors = await Promise.all([
      ...["koi", "pond", "today"].flatMap((t) => [
        straight("GET", t, pond.keys.publishable), straight("DELETE", `${t}?${t === "today" ? "code=neq.x" : "id=not.is.null"}`, pond.keys.publishable),
        straight("POST", t, pond.keys.publishable, "{}"), straight("PATCH", t, pond.keys.publishable, "{}"), straight("GET", t),
      ]),
      straight("POST", "rpc/leave_koi", pond.keys.publishable, JSON.stringify({ p_koi: "kohaku", p_color: "natural", p_subject: null, p_quote: 1, p_note: null, p_code: "x", p_most: 99 })),
      straight("POST", "rpc/next_letters", pond.keys.publishable, JSON.stringify({ p_not: [], p_seen: [], p_found: [], p_want: 1 })),
      straight("POST", "rpc/subject_letters", pond.keys.publishable, JSON.stringify({ p_about: "tired", p_not: [], p_read: [], p_want: 1 })),
      straight("POST", "rpc/letters_read", pond.keys.publishable, JSON.stringify({ p_ids: [] })),
      straight("POST", "rpc/swimming_koi", pond.keys.publishable, JSON.stringify({ p_want: 1 })),
      straight("POST", "rpc/found_counts", pond.keys.publishable, JSON.stringify({ p_ids: [] })),
      straight("POST", "rpc/report_letter", pond.keys.publishable, JSON.stringify({ p_id: "00000000-0000-4000-8000-000000000000", p_code: "x", p_most: 99 })),
    ]);
    is("nobody can read, add, change or delete directly", doors.every((s) => s === 401 || s === 403), doors);
    is("even the server's key can only use the seven functions", (await straight("GET", "koi", pond.keys.secret)) === 403);
    is("nothing was lost", count() === before);

    // Looking after it.
    pond.sql("truncate public.koi; insert into public.koi (koi, quote, state) values ('ogon', 1, 'shown'), ('showa', 4, 'shown')");
    pond.sql("update public.koi set state = 'hidden' where koi = 'ogon'");
    const seen = await Promise.all([next(visitor(), { want: 3 }), next(visitor(), { want: 3 })]);
    is("a hidden koi is never found", seen.flatMap((s) => s.letters).every((l) => l.koi === "showa"), seen);
    is("and does not swim", (await swimming()).koi.map((k) => k.koi).join() === "showa");
    pond.sql("update public.pond set new_koi_welcome = false");
    const paused = await visitor().post("leave", koi("asagi", 1));
    is("while paused, no new koi come in", paused.later === true && count() === 2, paused);
    is("but letters still go out", (await next(visitor())).letters.length === 1);
    pond.sql("update public.pond set new_koi_welcome = true");
    pond.setup();
    is("running setup.sql again loses nothing", count() === 2 && count("state = 'hidden'") === 1);

    // No connection.
    for (const mood of ["down", "slow"]) {
      pond.door.mood = mood;
      const t = Date.now();
      const [letters, left] = await Promise.all([next(visitor()), visitor().post("leave", koi("asagi", 1))]);
      is(`database ${mood}: a calm answer in ${((Date.now() - t) / 1000).toFixed(1)} s`, letters.status === 200 && letters.letters === null && left.later === true && Date.now() - t < 4000, { letters, left });
    }
    pond.door.mood = "ok";
    is("and it works again afterwards", (await next(visitor())).letters.length === 1);
    const bare = await start(PORT + 1, { SUPABASE_URL: "", SUPABASE_SECRET_KEY: "" });
    const alone = await (await fetch(`http://127.0.0.1:${PORT + 1}/api/pond`)).json();
    bare.kill();
    is("with no database at all, still a calm answer", alone.koi.length === 0);

    // Someone's own words.
    pond.sql("truncate public.koi, public.today");
    const writer = visitor();
    const text = "you are not behind.\nyou are just on your own road. <b>really</b> & 'truly' 🌿";
    const sent = await writer.post("leave", noted(text, { color: "indigo", subject: "scared" }));
    is("a note can be left, and waits", !!sent.id && pond.sql("select state, color, subject, quote is null from public.koi") === "waiting|indigo|scared|t", sent);
    is("it is kept exactly as plain text", pond.sql("select note from public.koi") === text, pond.sql("select note from public.koi"));
    // Every way a visitor could possibly be shown something.
    const everything = async () => {
      const all = await Promise.all([next(visitor(), { want: 3 }), list(visitor(), "scared"), list(writer, "scared"), visitor().post("read", { ids: [sent.id] }), next(writer, { want: 3 }), visitor().post("found", { ids: [sent.id] }), visitor().post("report", { id: sent.id }), fetch(`${site}/api/pond?${Math.random()}`).then((r) => r.json()), swimming()]);
      return JSON.stringify(all);
    };
    let seenByOthers = await everything();
    is("a waiting note reaches nobody, in any way", !seenByOthers.includes("behind") && !seenByOthers.includes(sent.id) && !seenByOthers.includes("scared"), seenByOthers);
    is("and nobody can report or read what they have not been shown", pond.sql("select state, delivered from public.koi") === "waiting|0");
    for (const state of ["hidden", "reported"]) {
      pond.sql(`update public.koi set state = '${state}'`);
      seenByOthers = await everything();
      is(`nor does a ${state} one`, !seenByOthers.includes("behind") && !seenByOthers.includes(sent.id) && !seenByOthers.includes("scared"), seenByOthers);
    }
    pond.sql("update public.koi set state = 'shown'");
    const found = (await list(visitor(), "scared"))[0];
    is("once approved, a stranger gets it with its color and subject", found?.note === text && found.color === "indigo" && found.subject === "scared" && found.quote === null, found);
    is("and it is counted for its subject", (await swimming()).letters.scared === 1);
    is("nobody has found it yet, so nothing is said", Object.keys((await writer.post("found", { ids: [sent.id] })).found).length === 0);
    const finder = visitor();
    is("but heavy, okay and good never bring it", (await next(finder, { want: 3 })).letters.length === 0);
    await list(finder, "scared");
    is("seeing it in the list is not yet reading it", count("delivered = 0") === 1);
    await finder.post("read", { ids: [sent.id] });
    is("then the writer hears that one person found it", (await writer.post("found", { ids: [sent.id] })).found[sent.id] === 1);
    is("other subjects are not mixed in", (await list(visitor(), "tired")).length === 0);

    // Reporting.
    const thanks = await finder.post("report", { id: sent.id });
    is("a reported letter goes at once", thanks.thanks === true && pond.sql("select state from public.koi") === "reported" && !(await everything()).includes("behind") && !(await swimming()).letters.scared);
    pond.sql("truncate public.koi, public.today; insert into public.koi (koi, note, state) select 'asagi', 'note ' || n, 'shown' from generate_series(1, 8) n; insert into public.koi (koi, quote, state) values ('showa', 1, 'shown')");
    const ids = pond.sql("select id from public.koi where note is not null").split("\n");
    const quoted = pond.sql("select id from public.koi where quote is not null");
    const angry = "198.51.100.9";
    await visitor(angry).post("report", { id: quoted });
    is("one of our own quotes cannot be reported away", count("state = 'shown'") === 9);
    await Promise.all(ids.map((id) => visitor(angry).post("report", { id })));
    is("one connection can report five a day, not empty the pond", count("state = 'reported'") === 5, count("state = 'reported'"));
    is("reporting does not use up leaving koi", !!(await visitor(angry).post("leave", koi("asagi"))).id);

    // What may not be in a note. Checked on the server, whatever the page did.
    const kind = "a kind message, never sent";
    const bad = ["see www.example.com", "write to me at someone@example.com", "call 555 123 4567", "i am @someone on insta", "find me on telegram: someone", "you are an a55h0le", "i want to die", "no reason to go on"];
    const no = await Promise.all(bad.map((note) => visitor().post("leave", noted(note))));
    is("links, emails, numbers, handles, slurs and hurting notes are not taken", no.every((r) => r.no === true && !r.id), no.map((r, i) => [bad[i], r.no]));
    is("and none of them was kept", !pond.sql("select coalesce(string_agg(note, ' '), '') from public.koi").match(/example|555|insta|telegram|die|go on/), kind);
    const odd2 = "a\u0000b\u202ec\u200b d";
    await visitor().post("leave", noted(odd2));
    is("invisible characters are taken out", pond.sql("select count(*) from public.koi where note = 'abc d'") === "1");

    // One subject's list: people first, the least read and then the newest, and each quote once.
    pond.sql(`truncate public.koi, public.today; insert into public.koi (koi, note, quote, subject, delivered, left_at, state) values
      ('asagi', 'read twice', null, 'tired', 2, now(), 'shown'), ('asagi', 'older', null, 'tired', 0, now() - interval '3 days', 'shown'), ('asagi', 'newer', null, 'tired', 0, now() - interval '1 day', 'shown'),
      ('asagi', null, 10, 'tired', 0, now(), 'shown'), ('asagi', null, 10, 'tired', 1, now(), 'shown'), ('asagi', null, 4, 'tired', 0, now() - interval '1 day', 'shown'),
      ('asagi', 'NOT YET', null, 'tired', 0, now(), 'waiting'), ('asagi', 'GONE', null, 'tired', 0, now(), 'reported'), ('asagi', 'AWAY', null, 'tired', 0, now(), 'hidden'),
      ('asagi', 'elsewhere', null, 'missing', 0, now(), 'shown'), ('asagi', 'for anyone', null, null, 0, now(), 'shown')`);
    const said = (l) => l.map((o) => o.note ?? o.quote).join();
    const idOf = (note) => pond.sql(`select id from public.koi where note = '${note}'`);
    is("a list has people first, newest and least read, then each quote once", said(await list(visitor(), "tired")) === "newer,older,read twice,10,4", said(await list(visitor(), "tired")));
    is("what this browser has read comes last", said(await list(visitor(), "tired", { read: [idOf("newer")] })) === "older,read twice,10,4,newer");
    is("and what it wrote itself is left out", said(await list(visitor(), "tired", { not: [idOf("older")] })) === "newer,read twice,10,4");
    await visitor().post("read", { ids: [idOf("newer"), idOf("NOT YET"), idOf("for anyone")] });
    is("a letter that was read lets the others go first", said(await list(visitor(), "tired")) === "older,newer,read twice,10,4" && count("delivered = 0 and note in ('NOT YET', 'for anyone')") === 2);
    is("the numbers count approved letters, not quotes", JSON.stringify(Object.entries((await swimming()).letters).sort()) === '[["missing",1],["tired",3]]', (await swimming()).letters);
    const brought = [];
    for (let i = 0; i < 12; i++) brought.push(...(await next(visitor(), { want: 3 })).letters);
    is("heavy, okay and good only ever get one for anyone at all", brought.length > 0 && brought.every((l) => l.subject === null && l.note === "for anyone"), brought);

    // A cheerful quote is never brought on its own, so the page can keep it from a heavy day.
    pond.sql("truncate public.koi; insert into public.koi (koi, note, subject, state) values ('asagi', 'rest', null, 'shown'), ('asagi', 'glad', 'good-day', 'shown'); insert into public.koi (koi, quote, state) values ('asagi', 12, 'shown'), ('asagi', 5, 'shown')");
    const pair = (await next(visitor())).letters.map((l) => l.note ?? l.quote).sort().join();
    is("a cheerful quote comes beside another letter, never instead of one", pair === "12,rest", pair);

    // A pond made with the older setup.sql.
    const DOORS = "drop function public.leave_koi, public.next_letters, public.subject_letters, public.letters_read, public.swimming_koi, public.found_counts, public.report_letter;";
    const old = (before) => readFile(new URL(`./old/setup-before-${before}.sql`, import.meta.url), "utf8");
    pond.sql(`drop table public.koi, public.pond, public.today; ${DOORS} drop type public.letter_state`);
    pond.sql(await old("notes"));
    pond.sql("insert into public.koi (koi, quote, delivered) values ('ogon', 1, 4), ('showa', 2, 0); insert into public.koi (koi, quote, hidden) values ('bekko', 3, true); update public.pond set new_koi_welcome = false; insert into public.today (code, day, koi_left) values ('x', (now() at time zone 'utc')::date, 7)");
    const was = pond.sql("select id, koi, quote, left_at, delivered from public.koi order by id");
    pond.setup();
    is("an older pond keeps every koi", pond.sql("select id, koi, quote, left_at, delivered from public.koi order by id") === was && pond.sql("select koi, state, color from public.koi order by koi") === "bekko|hidden|natural\nogon|shown|natural\nshowa|shown|natural");
    is("and its switch and counts", pond.sql("select new_koi_welcome from public.pond") === "f" && pond.sql("select code, koi_left, reports from public.today") === "x|7|0");
    pond.sql("update public.pond set new_koi_welcome = true; update public.koi set state = 'waiting' where koi = 'ogon'");
    pond.setup();
    is("a second time changes nothing", count("state = 'waiting'") === 1 && count("state = 'hidden'") === 1 && count() === 3);
    // Supabase takes a moment to see the new doors.
    let after;
    for (let i = 0; i < 20 && !after?.id; i++) after = (await new Promise((r) => setTimeout(r, 150)), await visitor().post("leave", noted("still here")));
    is("and it takes notes now", !!after.id && count("note = 'still here' and state = 'waiting'") === 1, after);
    is("the older doors are gone", Number(pond.sql("select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('leave_koi', 'next_letters')")) === 2);

    // And one made with the setup.sql from before "anyone at all".
    pond.sql(`drop table public.koi, public.pond, public.today; ${DOORS} drop type public.letter_state`);
    pond.sql(await old("anyone"));
    pond.sql("insert into public.koi (koi, note, subject, state, delivered) values ('ogon', 'keep me', 'tired', 'shown', 3), ('showa', 'still waiting', 'missing', 'waiting', 0); insert into public.koi (koi, quote, state) values ('bekko', 5, 'shown')");
    const kept = pond.sql("select * from public.koi order by id");
    pond.setup();
    pond.setup();
    is("the setup from last time keeps everything too, waiting letters waiting", pond.sql("select * from public.koi order by id") === kept);
    is("with one door for each thing", pond.sql("select string_agg(proname, ',' order by proname) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef") === "found_counts,leave_koi,letters_read,next_letters,report_letter,subject_letters,swimming_koi", pond.sql("select string_agg(proname, ',' order by proname) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef"));
    let newer;
    for (let i = 0; i < 20 && !newer?.length; i++) newer = (await new Promise((r) => setTimeout(r, 150)), await list(visitor(), "tired"));
    is("its letters can be read in their lists, and the new quotes left", said(newer) === "keep me" && !!(await visitor().post("leave", koi("kohaku", 25, { subject: "good-day" }))).id, newer);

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
