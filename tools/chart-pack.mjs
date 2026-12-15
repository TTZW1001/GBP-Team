// Optional CN public-chart corpus for offline integration tests, never reads a profile.
import { chartsOf, checkChart, sleep } from "../ui/catalogue.mjs";
import { normalizeBestdoriScoringChart as validate } from "../dist/adapter.mjs";
import { load, read, hash } from "./snapshot.mjs";
import { mkdirSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
const root = "data/charts/",
  d = load("data/medley"),
  rows = chartsOf(d.songsById);
mkdirSync(root, { recursive: true });
let active = 0,
  done = 0,
  hits = 0,
  network = 0,
  fail = 0,
  errors = 0;
const reasons = {};
function report() {
  let data = { available: rows.length, done, hits, network, fail, reasons };
  writeFileSync(root + "progress.json", JSON.stringify(data, null, 2));
}
for (const { key } of rows) {
  const path = root + key.replace("/", "-") + ".json";
  if (existsSync(path)) {
    try {
      const { chart, digest } = read(path);
      if (hash(JSON.stringify(chart)) === digest) {
        validate(chart);
        done++;
        hits++;
        continue;
      }
    } catch {}
  }
  if (errors >= 6) break;
  while (active >= 3) await sleep(100);
  active++;
  (async () => {
    try {
      let chart = d.charts[key];
      if (chart) hits++;
      else {
        network++;
        const response = await fetch(
          "https://hhwx.org/api/bandori/charts/" + key,
          { signal: AbortSignal.timeout(18000), redirect: "error" },
        );
        if (response.status === 429) {
          errors = 10;
          throw Error("rate limit");
        }
        if (!response.ok) throw Error("HTTP " + response.status);
        chart = checkChart(key, await response.json(), validate);
      }
      writeFileSync(
        path,
        JSON.stringify({ chart, digest: hash(JSON.stringify(chart)) }),
      );
      done++;
      if (errors < 6) errors = 0;
    } catch (e) {
      fail++;
      errors++;
      reasons[e.message] = (reasons[e.message] || 0) + 1;
    } finally {
      active--;
      report();
    }
  })();
  await sleep(310);
}
while (active) await sleep(200);
report();
console.log(read(root + "progress.json"));

if (done === rows.length) {
  const dest = root + "CN.gbpcharts";
  writeFileSync(dest, "GBP-Team charts 1\n");
  for (const { key } of rows) {
    const { chart } = read(root + key.replace("/", "-") + ".json");
    const raw = JSON.stringify(chart);
    appendFileSync(dest, key + " " + hash(key + " " + raw) + " " + raw + "\n");
  }
}
