// A Supabase of our own for testing: real Postgres and PostgREST (the program Supabase runs), with
// the same roles and a small door in front that checks keys the way theirs does. Nothing leaves this computer.
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { chmod, chown, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const newest = () => {
  const all = "/usr/lib/postgresql";
  return existsSync(all) ? join(all, readdirSync(all).sort((a, b) => b - a)[0], "bin") : "";
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function pretendSupabase({ port = 54321, postgrest = process.env.POSTGREST ?? "postgrest" } = {}) {
  const bin = process.env.POSTGRES_BIN ?? newest();
  const dir = await mkdtemp(join(tmpdir(), "pretend-supabase-"));
  const data = join(dir, "data");
  // Postgres refuses to run as root.
  const root = process.getuid?.() === 0;
  const who = root ? { uid: Number(spawnSync("id", ["-u", "postgres"]).stdout), gid: Number(spawnSync("id", ["-g", "postgres"]).stdout) } : {};
  if (root) await chown(dir, who.uid, who.gid);
  await chmod(dir, 0o755);
  const [dbPort, restPort] = [port + 1, port + 2];
  const run = (name, args) => {
    const { status, stderr } = spawnSync(join(bin, name), args, { ...who, cwd: dir, encoding: "utf8" });
    if (status) throw new Error(`${name}: ${stderr}`);
  };
  run("initdb", ["-D", data, "-U", "postgres", "--auth=trust", "-E", "UTF8", "--locale=C.UTF-8"]);
  const db = spawn(join(bin, "postgres"), ["-D", data, "-p", String(dbPort), "-k", dir, "-c", "listen_addresses=127.0.0.1"], { ...who, cwd: dir, stdio: "ignore" });
  const sql = (text, role = "postgres") => {
    const { status, stdout, stderr } = spawnSync(join(bin, "psql"), ["-h", "127.0.0.1", "-p", String(dbPort), "-U", role, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt", "-c", text], { encoding: "utf8" });
    if (status) throw new Error(stderr);
    return stdout.trim();
  };
  for (let i = 0; ; i++) {
    try {
      sql("select 1");
      break;
    } catch (error) {
      if (i > 50) throw error;
      await wait(100);
    }
  }
  // As generous as Supabase has ever been by default, so our own locks are what is tested.
  sql(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;`);
  const setup = await readFile(new URL("../supabase/setup.sql", import.meta.url), "utf8");
  sql(setup);

  const secret = randomBytes(32).toString("hex");
  const config = join(dir, "postgrest.conf");
  await writeFile(config, `db-uri = "postgres://authenticator@127.0.0.1:${dbPort}/postgres"\ndb-schemas = "public"\ndb-anon-role = "anon"\njwt-secret = "${secret}"\nserver-host = "127.0.0.1"\nserver-port = ${restPort}\n`);
  const rest = spawn(postgrest, [config], { stdio: "ignore" });
  const token = (role) => {
    const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const text = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 86400 })}`;
    return `${text}.${createHmac("sha256", secret).update(text).digest("base64url")}`;
  };
  const keys = { secret: `sb_secret_${randomBytes(12).toString("hex")}`, publishable: `sb_publishable_${randomBytes(12).toString("hex")}` };
  const roles = { [keys.secret]: token("service_role"), [keys.publishable]: token("anon") };
  // "ok", "down" (hangs up) or "slow" (never answers).
  const door = { mood: "ok" };
  const gate = createServer(async (q, r) => {
    if (door.mood === "down") return q.socket.destroy();
    if (door.mood === "slow") return;
    const body = [];
    for await (const chunk of q) body.push(chunk);
    const refuse = (message) => r.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ message }));
    const pass = roles[q.headers.apikey];
    if (!pass) return refuse("Invalid API key");
    // The new keys are not tokens, and are refused in the other place.
    if (q.headers.authorization) return refuse("Invalid JWT");
    const reply = await fetch(`http://127.0.0.1:${restPort}${q.url.replace(/^\/rest\/v1/, "")}`, {
      method: q.method,
      headers: { "content-type": q.headers["content-type"] ?? "application/json", authorization: `Bearer ${pass}` },
      body: ["GET", "HEAD"].includes(q.method) ? undefined : Buffer.concat(body),
    });
    r.writeHead(reply.status, { "content-type": reply.headers.get("content-type") ?? "" }).end(Buffer.from(await reply.arrayBuffer()));
  });
  await new Promise((r) => gate.listen(port, "127.0.0.1", r));
  for (let i = 0; ; i++) {
    const ok = await fetch(`http://127.0.0.1:${restPort}/`).then((r) => r.ok, () => false);
    if (ok) break;
    if (i > 100) throw new Error("PostgREST did not start; set POSTGREST to where it is.");
    await wait(100);
  }
  return {
    url: `http://127.0.0.1:${port}`,
    keys,
    door,
    sql,
    setup: () => sql(setup),
    async stop() {
      gate.closeAllConnections();
      gate.close();
      rest.kill();
      db.kill("SIGINT");
      await new Promise((r) => (db.exitCode === null ? db.once("exit", r) : r()));
      await rm(dir, { recursive: true, force: true });
    },
  };
}
