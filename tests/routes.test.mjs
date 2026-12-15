import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { skillChord, chartsOf, filterCharts, checkChart } from "../ui/catalogue.mjs";
test("skill chord detection covers either note order and ignores ordinary chords", () => {
  const a = { timeSeconds: 1 }, b = { ...a, isSkillTrigger: true };
  assert.ok(skillChord([a,b]) && skillChord([b,a]));
  assert.equal(skillChord([a,a,{ ...b, timeSeconds: 1.01 }]), false);
  assert.equal(skillChord([a, { ...b, timeSeconds: 1.0000001 }]), false);
});
const code = buildSync({
  entryPoints: ["ui/resources.ts"],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
}).outputFiles[0].contents;
const { Batch, Throttle } = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
);
test("CN dates, number bounds, mode split and partial coverage", () => {
  const song = {
    publishedAt: [0, 0, 0, 1],
    length: 89,
    difficulty: [
      { playLevel: 5 },
      { playLevel: 25 },
      { playLevel: 26 },
      { playLevel: 27 },
      { playLevel: 30, publishedAt: [0, 0, 0, 99] },
    ],
  };
  const rows = chartsOf(
    { 1: song, 2: song, 3: { ...song, closedAt: [0, 0, 0, 4] } },
    10,
  );
  assert.equal(rows.length, 8);
  const filter = (f) =>
    filterCharts(rows, new Set(rows.slice(0, 6).map((x) => x.key)), f, true);
  assert.equal(filter({ high: 26 }).eligible, 6);
  assert.equal(filter({ low: 26 }).eligible, 4);
  assert.equal(filter({ scope: "cached", low: 26 }).eligible, 2);
  const r = filter({
    scope: "custom",
    include: "1，2",
    skip: "2",
    low: 25,
    high: 26,
    split: true,
    autoHigh: 5,
  });
  assert.deepEqual(
    r.rows.map((t) => [t.level, t.manual, t.auto]),
    [
      [5, false, true],
      [25, true, false],
      [26, true, false],
    ],
  );
  assert.equal(filter({ kinds: ["hard"] }).eligible, 2);
  assert.throws(() => filter({ low: 27, high: 26 }));
  assert.throws(() =>
    checkChart(
      "2/hard",
      { success: true, data: { songId: 1, difficulty: "hard", chart: [] } },
      () => {},
    ),
  );
});
test("batch: checkpoint, resume, retry only failures, cancel, offline throttle", async () => {
  let saved;
  const db = {
    transaction() {
      const tx = {
        objectStore: () => ({
          put(value) {
            saved = structuredClone(value);
            return {};
          },
          get() {
            return { result: structuredClone(saved) };
          },
        }),
      };
      queueMicrotask(() => tx.oncomplete());
      return tx;
    },
  };
  let calls = [];
  const make = () =>
    new Batch(
      db,
      async (k, x) => {
        calls.push(x);
        if (x === "a" && calls.length === 1) throw Error("429");
      },
      () => {},
      () => true,
    );
  const a = make();
  await a.start("charts", ["a", "b"]);
  assert.equal(saved.status, "paused");
  const b = make();
  await b.restore();
  await b.control("resume");
  await b.control("retry");
  assert.deepEqual(calls, ["a", "b", "a"]);
  assert.deepEqual(saved.failed, []);
  await b.control("cancel");
  assert.equal(saved.status, "cancelled");
  const t = new Throttle(() => false);
  await assert.rejects(
    t.run(() => calls.push("unexpected")),
    /离线/,
  );
  assert.equal(t.requests, 0);
});
