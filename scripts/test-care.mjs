import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = await mkdtemp(join(tmpdir(), "fish-pond-"));
const outfile = join(dir, "care.cjs");
await build({ entryPoints: ["scripts/test-care.ts"], outfile, bundle: true, platform: "node" });
const { status } = spawnSync(process.execPath, [outfile], { stdio: "inherit" });
await rm(dir, { recursive: true });
process.exit(status ?? 1);
