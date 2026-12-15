import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const exe = fileURLToPath(
  new URL(
    "../target/release/gbp-team" + (process.platform === "win32" ? ".exe" : ""),
    import.meta.url,
  ),
);
export function native(job) {
  const result = spawnSync(exe, [], {
    input: JSON.stringify(job),
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(result.stderr || String(result.signal));
  return JSON.parse(result.stdout);
}
