import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { catalog } from "../dist/adapter.mjs";
export const hash = (raw) => createHash("sha256").update(raw).digest("hex");
export const read = (path) =>
  JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
export function load(dir, manifest = read(join(dir, "manifest.json"))) {
  if (manifest.version !== 1 || manifest.server !== "cn")
    throw Error("Unsupported snapshot");
  if (new Set(Object.values(manifest.masterVersions)).size !== 1)
    throw Error("Mixed CN versions");
  const required = [
    "cards",
    "skills",
    "areaItems",
    "characters",
    "events",
    "music",
  ];
  for (const name of required)
    if (!manifest.files[name]) throw Error("Missing dataset " + name);
  const masters = { charts: {} };
  for (const [name, digest] of Object.entries(manifest.files)) {
    if (!/^[a-f0-9]{64}$/.test(digest)) throw Error("Invalid digest");
    const bytes = readFileSync(join(dir, digest + ".json"));
    if (hash(bytes) !== digest)
      throw Error("Snapshot checksum mismatch " + name);
    const data = JSON.parse(bytes);
    if (name.startsWith("chart/")) masters.charts[name.slice(6)] = data;
    else if (required.includes(name)) masters[name] = data;
    else throw Error("Unknown dataset " + name);
  }
  return { ...catalog(masters), snapshot: hash(JSON.stringify(manifest)) };
}
export function seed(dir, baseline, medley) {
  if (existsSync(join(dir, "manifest.json")))
    throw Error("Use a new directory for each snapshot");
  mkdirSync(dir, { recursive: true });
  const refs = read(join(baseline, "sources.json"));

  const manifest = {
    version: 1,
    server: "cn",
    files: {},
    sources: {},
    masterVersions: {},
  };
  for (const [key, ref] of Object.entries(refs)) {
    if (!key.startsWith("hh-") || (!medley && key.startsWith("hh-charts-") && key !== "hh-charts-1-expert")) continue;
    const bytes = readFileSync(
      join(baseline, key + ".json"),
    );
    if (hash(bytes) !== ref.sha256) throw Error("Bad source " + key);
    const { success, data } = JSON.parse(bytes);
    if (!success) throw Error(key);
    const name = data.chart
      ? "chart/" + data.songId + "/" + data.difficulty
      : key.replace("hh-master-", "").replace("characters-main", "characters");
    const raw = JSON.stringify(data.payload ?? data.chart ?? data);
    manifest.files[name] = hash(raw);
    manifest.sources[name] = ref;
    if (data.masterVersions)
      manifest.masterVersions[name] = data.masterVersions.cn;
    writeFileSync(join(dir, hash(raw) + ".json"), raw);
  }
  if (new Set(Object.values(manifest.masterVersions)).size !== 1)
    throw Error("Mixed CN versions");
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
}
