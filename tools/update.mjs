import { isDeepStrictEqual } from "node:util";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { hash, read, load } from "./snapshot.mjs";
import { normalizeBestdoriScoringChart } from "../dist/adapter.mjs";

const paths = {
  cards: "cards",
  characters: "characters/main",
  skills: "skills",
  areaItems: "areaItems",
  music: "music",
  events: "events",
};
const primary = "https://hhwx.org/api/bandori/";
const auditUrl = "https://bestdori.com/api/cards/all.5.json";
function atomic(path, bytes) {
  const tmp = path + "." + randomUUID() + ".tmp";
  writeFileSync(tmp, bytes, { flag: "wx" });
  renameSync(tmp, path);
}
function blob(dir, raw) {
  const digest = hash(raw),
    dest = join(dir, digest + ".json");
  if (!existsSync(dest) || hash(readFileSync(dest)) !== digest)
    atomic(dest, raw);
  return digest;
}
function openSnapshot(dir, id) {
  if (!/^[0-9a-f]{64}$/.test(id)) throw Error("Bad version pointer");
  const raw = readFileSync(join(dir, id + ".json"));
  if (hash(raw) !== id) throw Error("Bad manifest digest");
  const manifest = JSON.parse(raw);
  return { id, manifest, data: load(dir, manifest) };
}
function current(dir, seed) {
  const issues = [];
  for (const file of ["current.json", "previous.json"]) {
    const p = join(dir, file);
    if (!existsSync(p)) continue;
    try {
      return { ...openSnapshot(dir, read(p).id), issues };
    } catch (e) {
      issues.push(file + " " + e.message);
    }
  }
  if (existsSync(join(seed, "manifest.json"))) {
    try {
      return {
        data: load(seed),
        manifest: read(join(seed, "manifest.json")),
        issues,
      };
    } catch (e) {
      issues.push("seed " + e.message);
    }
  }
  return { manifest: { files: {} }, issues };
}
function chartPath(key) {
  if (!/^\d+\/(easy|normal|hard|expert|special)$/.test(key))
    throw Error("Invalid chart key");
  return "chart/" + key;
}
function validate(data, prior, bd) {
  for (const table of [
    data.cardsById,
    data.skillsById,
    data.events,
    data.songsById,
    data.charactersById,
    data.areaItemsById,
  ])
    if (!Object.keys(table).length) throw Error("Empty master");
  if (!Object.values(data.cardsById).some((c) => c.releasedAt?.[3]))
    throw Error("No CN cards");
  prior ??= data;
  const conflicts = [];
  for (const [k, old] of Object.entries(prior.cardsById))
    if (old.releasedAt?.[3] && !data.cardsById[k]?.releasedAt?.[3])
      throw Error("CN card disappeared " + k);
  for (const [k, c] of Object.entries(data.cardsById)) {
    if (
      !data.skillsById[c.skillId]?.activationEffect ||
      !data.charactersById[c.characterId]?.bandId ||
      !c.stat?.[1] ||
      !c.levelLimit
    )
      throw Error("Invalid CN card reference " + k);
    const b = bd?.[k];
    if (!b?.releasedAt?.[3]) continue;
    const fields = ["characterId", "skillId", "attribute", "stat"].filter(
      (f) => !isDeepStrictEqual(b[f], c[f]),
    );
    if (fields.length) conflicts.push({ id: k, fields });
  }
  for (const [old, next] of [
    [prior.events, data.events],
    [prior.songsById, data.songsById],
    [prior.areaItemsById, data.areaItemsById],
    [prior.skillsById, data.skillsById],
    [prior.charactersById, data.charactersById],
  ]) {
    if (Object.keys(old).some((k) => !next[k]))
      throw Error("Incomplete master");
  }
  for (const e of Object.values(data.events))
    if (!e.eventType || !Array.isArray(e.startAt)) throw Error("Invalid event");
  for (const song of Object.values(data.songsById))
    if (!song.difficulty || !Array.isArray(song.publishedAt))
      throw Error("Invalid music");
  for (const item of Object.values(data.areaItemsById))
    if (!item.level || !item.targetAttributes || !item.targetBandIds)
      throw Error("Invalid area item");
  for (const [key, chart] of Object.entries(data.charts)) {
    if (!data.songsById[key.split("/")[0]]) throw Error("Chart missing music");
    normalizeBestdoriScoringChart(chart);
  }
  return conflicts;
}
async function download(fetcher, url, meta) {
  const headers = {};
  if (meta?.etag) headers["If-None-Match"] = meta.etag;
  if (meta?.modified) headers["If-Modified-Since"] = meta.modified;
  const r = await fetcher(url, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (r.status === 304 && meta) return { meta, unchanged: true };
  if (!r.ok) throw Error(url + " HTTP " + r.status);
  const raw = new Uint8Array(await r.arrayBuffer());
  const content = JSON.parse(new TextDecoder().decode(raw));
  return {
    content,
    meta: {
      url,
      etag: r.headers.get("etag"),
      modified: r.headers.get("last-modified"),
      sha256: hash(raw),
      maxAge: Number(
        r.headers.get("cache-control")?.match(/max-age=(\d+)/)?.[1] ?? 300,
      ),
    },
  };
}
// Only public paths cross the network boundary. Never pass a library here.
export async function update({
  dir = "data/live",
  seed = "data/public",
  charts = [],
  offline = false,
  localFirst = false,
  force = false,
  fetcher = fetch,
  mastersOnly = false,
} = {}) {
  const wanted = charts.map(chartPath);
  const previous = current(dir, seed);
  const cached = {
    data: previous.data,
    version: previous.id ?? previous.data?.snapshot,
    contentVersion: previous.manifest.contentVersion,
    issues: previous.issues,
  };
  if (offline && !previous.data)
    throw Error("No valid offline snapshot " + previous.issues.join(", "));
  if (offline || (localFirst && previous.data)) return { ...cached, state: "offline" };
  const old = previous.manifest;
  const keys = [
    ...new Set([
      ...Object.keys(paths),
      ...Object.keys(old.files).filter(
        (k) => k.startsWith("chart/") && (!mastersOnly || previous.id),
      ),
      ...wanted,
    ]),
  ];
  const now = Date.now();
  if (
    previous.id &&
    !force &&
    !previous.issues.length &&
    keys.every((k) => old.files[k]) &&
    now < old.nextCheck
  )
    return { ...cached, state: "fresh" };
  try {
    mkdirSync(dir, { recursive: true });
    const next = {
      version: 1,
      server: "cn",
      masterVersions: {},
      sources: {},
      files: {},
      checked: now,
    };
    let changed = 0,
      notModified = 0;
    async function pull(key) {
      const chart = key.startsWith("chart/");
      if (chart && mastersOnly && previous.id && old.files[key]) {
        next.files[key] = old.files[key];
        next.sources[key] = old.sources[key];
        return;
      }
      const url =
        primary +
        (chart
          ? "charts/" + chartPath(key.slice(6)).slice(6)
          : "master/" + paths[key]);
      const res = await download(
        fetcher,
        url,
        previous.id ? old.sources[key] : null,
      );
      next.sources[key] = res.meta;
      if (res.unchanged) {
        next.files[key] = old.files[key];
        notModified++;
        if (old.masterVersions[key])
          next.masterVersions[key] = old.masterVersions[key];
        return;
      }
      const { success, data } = res.content;
      if (!success || !data) throw Error("Bad response " + key);
      if (
        chart &&
        ("chart/" + data.songId + "/" + data.difficulty !== key ||
          !Array.isArray(data.chart))
      )
        throw Error("Chart mismatch");
      if (["characters", "skills", "areaItems"].includes(key)) {
        if (!data.masterVersions?.cn || !data.payload)
          throw Error("Missing CN version");
        next.masterVersions[key] = data.masterVersions.cn;
      }
      next.files[key] = blob(
        dir,
        JSON.stringify(chart ? data.chart : (data.payload ?? data)),
      );
      if (next.files[key] !== old.files[key]) changed++;
    }
    for (let i = 0; i < keys.length; i += 3)
      await Promise.all(keys.slice(i, i + 3).map(pull));
    // Reorder keys so parallel completion does not change the content version.
    next.files = Object.fromEntries(keys.map((k) => [k, next.files[k]]));
    const view = load(dir, next);
    let bd;
    try {
      const audit = await download(
        fetcher,
        auditUrl,
        previous.id && old.auditDigest ? old.comparison : null,
      );
      if (audit.unchanged) {
        const raw = readFileSync(join(dir, old.auditDigest + ".json"));
        if (hash(raw) !== old.auditDigest) throw Error("Bad audit digest");
        bd = JSON.parse(raw);
        notModified++;
      } else bd = audit.content;
      if (!bd || !Object.keys(bd).length)
        throw Error("Missing comparison data");
      next.comparison = audit.meta;
      next.auditDigest = blob(dir, JSON.stringify(bd));
    } catch (e) {
      bd = undefined;
      previous.issues.push("Bestdori audit unavailable: " + e.message);
    }
    next.conflicts = validate(view, previous.data, bd);
    next.contentVersion = hash(JSON.stringify(next.files));
    next.nextCheck =
      now +
      1000 * Math.min(...Object.values(next.sources).map((s) => s.maxAge));
    const id = blob(dir, JSON.stringify(next));
    const snapshot = openSnapshot(dir, id);
    const active = join(dir, "current.json");
    if (
      previous.id &&
      (old.contentVersion !== next.contentVersion ||
        !existsSync(join(dir, "previous.json")))
    )
      atomic(join(dir, "previous.json"), JSON.stringify({ id: previous.id }));
    atomic(active, JSON.stringify({ id }));
    return {
      data: snapshot.data,
      version: id,
      contentVersion: next.contentVersion,
      state: "checked",
      changed,
      notModified,
      conflicts: next.auditDigest ? next.conflicts.length : null,
      issues: previous.issues,
    };
  } catch (e) {
    if (!previous.data) throw e;
    return {
      ...cached,
      state: "fallback",
      issues: [...previous.issues, e.message],
    };
  }
}
