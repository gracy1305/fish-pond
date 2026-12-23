// Packs the same pond the site uses into preview/dist, for a private preview link.
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const out = "preview/dist";
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({
  entryPoints: { engine: "lib/pond/page.ts" },
  outdir: out,
  // What is only needed later stays in its own file, as on the site.
  splitting: true,
  chunkNames: "part-[name]-[hash]",
  bundle: true,
  format: "esm",
  minify: true,
  target: "es2022",
});
await cp("public/pond", `${out}/pond`, { recursive: true });
let css = await readFile("app/globals.css", "utf8");
for (const name of ["instrument-serif", "instrument-serif-italic"]) {
  const font = await readFile(`public/fonts/${name}.woff2`, "base64");
  css = css.replace(`/fonts/${name}.woff2`, () => `data:font/woff2;base64,${font}`);
}
const page = await readFile("preview/index.html", "utf8");
await writeFile(`${out}/index.html`, page.replace("SITE_CSS", () => css));
