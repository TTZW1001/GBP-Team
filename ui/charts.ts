import { skillChord, chartsOf, checkChart, filterCharts } from "./catalogue.mjs";
import { normalizeBestdoriScoringChart as normalize } from "../adapter";
import { store } from "./storage";
import { hash } from "../tools/snapshot.mjs";

type RecordData = {
  raw: string;
  digest: string;
  etag?: string;
  modified?: string;
};
export class ChartCache {
  private local = new Set<string>();
  private chords = new Set<string>();
  private compiled = new Map<string, string>();
  private pending = new Map<string, Promise<void>>();
  private seed: Record<string, any> = {};
  rows: ReturnType<typeof chartsOf> = [];
  constructor(
    private db: IDBDatabase,
    private fetcher: any,
    private stage: (batch: any) => Promise<void>,
  ) {}
  async init(data: any, seed: any) {
    this.rows = chartsOf(data.songsById);
    this.seed = { ...seed, ...data.charts };
    this.local = new Set(await store(this.db, "charts", (s) => s.getAllKeys()));
    return this.keys();
  }
  keys() {
    return this.rows
      .filter((r) => this.local.has(r.key) || this.seed[r.key])
      .map((r) => r.key);
  }
  private async read(key: string) {
    if (this.local.has(key)) {
      const v = await store<RecordData>(this.db, "charts", (s) => s.get(key));
      if (v && hash(v.raw) === v.digest) return v;
      this.local.delete(key);
      this.compiled.delete(key);
      await store(this.db, "charts", (s) => s.delete(key), true);
    }
    if (this.seed[key]) {
      const raw = JSON.stringify(this.seed[key]);
      return { raw, digest: hash(raw) } as RecordData;
    }
  }
  async get(key: string) {
    const v = await this.read(key);
    if (!v) throw Error("缺少谱面 " + key + "，请在游戏数据中补全");
    return JSON.parse(v.raw);
  }
  ensure(key: string, recheck = false) {
    const old = this.pending.get(key);
    if (old) return old;
    const task = this.download(key, recheck).finally(() =>
      this.pending.delete(key),
    );
    this.pending.set(key, task);
    return task;
  }
  private async download(key: string, recheck: boolean) {
    if (!this.rows.some((r) => r.key === key)) throw Error("国服未开放此谱面");
    const prior = await this.read(key);
    if (prior && !recheck) return;
    const headers: Record<string, string> = {};
    if (prior?.etag) headers["If-None-Match"] = prior.etag;
    if (prior?.modified) headers["If-Modified-Since"] = prior.modified;
    const res = await this.fetcher(
      "https://hhwx.org/api/bandori/charts/" + key,
      { headers },
    );
    if (res.status === 304 && prior) return;
    if (!res.ok) throw Error("HTTP " + res.status);
    const raw = JSON.stringify(checkChart(key, await res.json(), normalize));
    const v = {
      raw,
      digest: hash(raw),
      etag: res.headers.get("etag"),
      modified: res.headers.get("last-modified"),
    };
    if (
      prior?.digest !== v.digest ||
      prior?.etag !== v.etag ||
      prior?.modified !== v.modified
    ) {
      await store(this.db, "charts", (s) => s.put(v, key), true);
      this.local.add(key);
      this.compiled.delete(key);
    }
  }

  async importPack(file: File) {
    const valid = new Set(this.rows.map((r) => r.key));
    const reader = file
      .stream()
      .pipeThrough(new TextDecoderStream())
      .getReader();
    let buffer = "",
      header = false,
      count = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      if (buffer.length > 4194304) throw Error("谱面记录过长");
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      for (const line of lines) {
        if (!header) {
          if (line !== "GBP-Team charts 1") throw Error("谱面包版本错误");
          header = true;
          continue;
        }
        const pos = line.indexOf(" "),
          key = line.slice(0, pos),
          raw = line.slice(pos + 66);
        if (pos < 1 || hash(key + " " + raw) !== line.slice(pos + 1, pos + 65))
          throw Error("谱面包校验失败");
        if (!valid.has(key) || (await this.read(key))) continue;
        normalize(JSON.parse(raw));
        await store(
          this.db,
          "charts",
          (s) => s.put({ raw, digest: hash(raw) }, key),
          true,
        );
        this.local.add(key);
        if (++count % 128 === 0) postMessage({ pack: count });
      }
    }
    if (!header || buffer) throw Error("谱面包不完整");
    return count;
  }
  hasChord(key: string) {
    return this.chords.has(key);
  }
  async select(settings: any, allowAuto: boolean, cancel: () => boolean) {
    const { eligible, rows } = filterCharts(
      this.rows,
      new Set(this.keys()),
      settings,
      allowAuto,
    );
    if (!eligible) throw Error("没有符合筛选条件的国服谱面");
    if (!rows.length)
      throw Error("符合条件 " + eligible + " 张，已缓存 0 张。请先下载谱面");
    const selected: any[] = [];
    let skipped = 0;
    let first: any;
    for (let start = 0; start < rows.length; start += 32) {
      if (cancel()) throw Error("已取消");
      const group = rows.slice(start, start + 32);
      const batch: Record<string, any> = {};
      const loaded = await Promise.all(
        group.map(async (row) => {
          const cached = this.compiled.get(row.key);
          if (cached && cached.startsWith(row.level + ":") && first)
            return { row, key: cached };
          const data = await this.read(row.key);
          if (!data) return;
          const key = row.level + ":" + row.key + ":" + data.digest;
          const raw = JSON.parse(data.raw);
          if (key !== cached) {
            const notes = normalize(raw);
            if (skillChord(notes)) this.chords.add(row.key);
            else this.chords.delete(row.key);
            batch[key] = {
              slot: 0,
              songId: row.songId,
              difficulty: row.difficulty,
              playLevel: row.level,
              notes,
            };
          }
          return { row, key, raw };
        }),
      );
      if (Object.keys(batch).length) await this.stage(batch);
      for (const item of loaded) {
        if (!item) continue;
        const { row, key } = item;
        this.compiled.set(row.key, key);
        if (settings.skipChords && this.chords.has(row.key)) {
          skipped++;
          continue;
        }
        first ??= {
          song: { songId: row.songId, difficulty: row.difficulty },
          chart: item.raw,
          key: row.key,
        };
        selected.push({ key, manual: row.manual, auto: row.auto, ms: row.ms });
      }
      if (start % 256 === 0)
        postMessage({ compiled: start + group.length, total: rows.length });
    }
    if (!first && skipped) throw Error("排除技能双押后没有可用缓存，请补全谱面或取消筛选");
    if (!first) throw Error("缓存校验失败，请补全谱面");
    return { first, rows: selected, eligible: eligible - skipped, skipped };
  }
}
