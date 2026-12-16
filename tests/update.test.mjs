import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { update } from "../tools/update.mjs";
import { read } from "../tools/snapshot.mjs";
const sources = read("data/inputs/sources.json");
const urls = Object.fromEntries(
  Object.entries(sources).map(([key, v]) => [v.url, key]),
);
function fixture(t, cold = false) {
  const dir = mkdtempSync(join(tmpdir(), "gbp-update-"));
  t.after(() => rmSync(dir, { recursive: true }));
  let calls = 0;
  const run = (change, force = true, mastersOnly = false, localFirst = false) =>
    update({
      dir,
      force,
      mastersOnly,
      localFirst,
      ...(cold ? { seed: join(dir, "empty"), charts: mastersOnly ? [] : ["1/expert"] } : {}),
      fetcher: async (url, { headers }) => {
        calls++;
        if (mastersOnly) assert.ok(!url.includes("/charts/"));
        const name = urls[url];
        assert.ok(name);
        const raw = read("data/inputs/" + name + ".json");
        if (change?.(name, raw))
          return Response.json(raw, { headers: { etag: '"two"' } });
        if (headers["If-None-Match"])
          return new Response(null, { status: 304 });
        return Response.json(raw, { headers: { etag: '"one"' } });
      },
    });
  return { run, dir, calls: () => calls };
}
test("desktop starts without a seed, then reuses durable masters without fetching charts", async (t) => {
  const f = fixture(t, true);
  const first = await f.run(null, false, true, true);
  assert.equal(first.state, "checked");
  assert.deepEqual(Object.keys(first.data.charts), []);
  const count = f.calls();
  const second = await f.run(null, true, true, true);
  assert.equal(second.state, "offline");
  assert.equal(second.version, first.version);
  assert.equal(f.calls(), count);
});
test("conditional update, fresh cache, explicit CN overrides, one-table delta", async (t) => {
  const f = fixture(t);
  const a = await f.run();
  assert.equal(a.state, "checked", JSON.stringify(a.issues));
  assert.equal(a.conflicts, 10);
  assert.equal(a.data.cardsById[10001].characterId, 22);
  const count = f.calls();
  assert.equal((await f.run(null, false)).state, "fresh");
  assert.equal(count, f.calls());
  const b = await f.run();
  assert.equal(b.notModified, count);
  assert.equal(b.changed, 0);
  assert.equal(b.contentVersion, a.contentVersion);
  const c = await f.run(
    (key, r) =>
      key === "hh-master-events" && (r.data[1].eventName[3] = "changed"),
  );
  assert.equal(c.changed, 1);
  assert.notEqual(c.contentVersion, b.contentVersion);
  const meta = read(join(f.dir, c.version + ".json"));
  writeFileSync(join(f.dir, meta.files.events + ".json"), "corrupted");
  const fallback = await update({ dir: f.dir, offline: true });
  assert.equal(fallback.version, b.version);
  assert.ok(fallback.issues.length);
});
test("failed network, mixed versions, incomplete cards and chart rejection leave pointer intact", async (t) => {
  const f = fixture(t),
    a = await f.run();
  const bad = [
    (k, x) => k === "hh-master-skills" && (x.data.masterVersions.cn = "other"),
    (k, x) => k === "hh-master-cards" && delete x.data[1],
    (k, x) => k === "hh-master-cards" && (x.data[1].skillId = 99999),
    (k, x) => k === "hh-charts-1-expert" && (x.data.chart = []),
    () => {
      throw Error("offline");
    },
  ];
  for (const fail of bad) {
    const res = await f.run(fail);
    assert.equal(res.state, "fallback");
    assert.equal(res.version, a.version);
    assert.equal(read(join(f.dir, "current.json")).id, a.version);
  }
  await assert.rejects(
    update({ dir: f.dir, charts: ["../invalid"] }),
    /chart key/,
  );
});

test("cold install, no valid fallback and optional audit outage", async (t) => {
  const f = fixture(t, true);
  await assert.rejects(
    update({ dir: f.dir, seed: f.dir, offline: true }),
    /No valid/,
  );
  await assert.rejects(
    f.run((k, x) => k === "hh-master-events" && (x.data = {})),
    /Empty master/,
  );
  const a = await f.run((k) => {
    if (!k.startsWith("hh-")) throw Error("audit offline");
  });
  assert.equal(a.state, "checked");
  assert.equal(a.conflicts, null);
  assert.match(a.issues.join(), /audit offline/);
});

test("masters-only sync never revalidates previously acquired charts", async (t) => {
  const f = fixture(t);
  await f.run();
  const r = await f.run(null, true, true);
  assert.equal(r.state, "checked", JSON.stringify(r.issues));
  assert.ok(r.data.charts["1/expert"]);
});
