import { readFileSync } from "node:fs";
import {
  initSync,
  runMedleySearchJson,
  runSingleSearchJson,
  runScoreControlJson,
} from "../data/inputs/bandori_medley.js";
initSync({
  module: readFileSync(
    "data/inputs/bandori_medley_bg.wasm",
  ),
});
const idle = () => undefined;
export function wasm(job) {
  const json = JSON.stringify(job.input);
  if (job.mode === "control")
    return JSON.parse(runScoreControlJson(json, idle));
  const run = job.mode === "medley" ? runMedleySearchJson : runSingleSearchJson;
  return JSON.parse(run(json, 128 * 1024 * 1024, idle, idle, idle)).outcome;
}
