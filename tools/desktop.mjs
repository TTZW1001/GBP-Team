import { build } from "esbuild";
import { mkdirSync, copyFileSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
const dir = "desktop/web/";
mkdirSync(dir, { recursive: true });
for (const f of ["index.html", "style.css"]) copyFileSync("ui/" + f, dir + f);
const assets = ["index.html", "style.css", "app.js", "worker.js"];
if (readdirSync(dir).some(name => !assets.includes(name)))
  throw Error("Move legacy seed.json or other extra files out of desktop/web before building.");
await build({
  entryPoints: ["ui/app.ts", "ui/worker.ts"],
  bundle: true,
  minify: true,
  platform: "browser",
  target: "es2022",
  define: { Buffer: "undefined", __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync("desktop/tauri.conf.json", "utf8")).version) },
  outdir: dir,
  alias: Object.fromEntries(
    ["fs", "path", "crypto", "util"].map((k) => [
      "node:" + k,
      resolve("ui/cache.ts"),
    ]),
  ),
  plugins: [
    {
      name: "adapter",
      setup(b) {
        b.onResolve({ filter: /dist\/adapter.mjs$/ }, () => ({
          path: resolve("adapter/index.ts"),
        }));
      },
    },
  ],
});
