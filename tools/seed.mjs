import { existsSync } from "node:fs";
import { load, seed } from "./snapshot.mjs";
for (const dir of ["data/public", "data/medley"]) {
  if (!existsSync(dir + "/manifest.json")) seed(dir, "data/inputs", dir === "data/medley");
  load(dir);
}
