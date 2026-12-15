import { update } from "./update.mjs";
const args = process.argv.slice(2);
const { data, ...report } = await update({
  offline: args.includes("--offline"),
  force: args.includes("--force"),
  charts: args.filter((k) => !k.startsWith("--")),
});
console.log(JSON.stringify(report, null, 2));
if (report.state === "fallback") process.exitCode = 2;
