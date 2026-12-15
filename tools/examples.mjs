import { writeFileSync } from "node:fs";
import { load, read } from "./snapshot.mjs";
import { prepare, importLibrary } from "../dist/adapter.mjs";
const data = load("data/public");
const library = importLibrary(read("examples/library.json"));
for (const objective of ["power", "score", "pt", "control"]) {
  const job = prepare(data, library, read("examples/" + objective + ".json"));
  writeFileSync(
    "examples/" + objective + ".job.json",
    JSON.stringify(job, null, 2),
  );
}
