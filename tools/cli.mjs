import { read, load } from "./snapshot.mjs";
import {
  importLibrary,
  prepare,
  present,
  decodeMedleyProfile,
} from "../dist/adapter.mjs";
import { native } from "./native.mjs";
import { update } from "./update.mjs";
const args = process.argv.slice(2);
const [action, path, requestFile, dir] = args.filter((a) => a !== "--offline");
async function main() {
  if (!path || !["inspect", "prepare", "run"].includes(action))
    throw Error(
      "Usage: node tools/cli.mjs inspect PROFILE | (prepare|run) PROFILE REQUEST [PUBLIC_DIR]",
    );
  const library = importLibrary(read(path));
  if (action === "inspect") {
    const view = decodeMedleyProfile(library.payload);
    return {
      version: library.version,
      source: library.source,
      server: view.server,
      cards: view.cards.length,
      excluded: view.cards.filter((c) => c.isExcluded).length,
      areaItems: view.areaItems.length,
      characterBonuses: view.characterBonuses.length,
    };
  }
  const r = read(requestFile);
  let data, contentVersion;
  if (dir) data = load(dir);
  else {
    const songs = r.songs ?? (r.song ? [r.song] : []);
    const sync = await update({
      offline: args.includes("--offline"),
      charts: songs.map((s) => s.songId + "/" + s.difficulty),
    });
    if (sync.issues.length)
      console.error("Public data:", sync.state, sync.issues.join("; "));
    data = sync.data;
    contentVersion = sync.contentVersion;
  }
  const job = prepare(data, library, r);
  if (action === "prepare") return job;
  return {
    snapshot: data.snapshot,
    contentVersion,
    ...present(data, r, job, native(job)),
  };
}
try {
  console.log(JSON.stringify(await main(), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
