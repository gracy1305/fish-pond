import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = await mkdtemp(join(tmpdir(), "fish-pond-"));
const outfile = join(dir, "long-swim.cjs");
await build({ entryPoints: ["scripts/long-swim.ts"], outfile, bundle: true, platform: "node" });
const { status } = spawnSync(process.execPath, [outfile, ...process.argv.slice(2)], { stdio: "inherit" });
await rm(dir, { recursive: true });
process.exit(status ?? 1);
