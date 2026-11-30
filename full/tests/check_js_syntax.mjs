// Syntax-check every browser/development and test JavaScript module without executing it.
import { readdirSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = path.dirname(ROOT);
const files = [];
function collect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (["node_modules", "__pycache__", "data"].includes(entry.name)) continue;
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) collect(target);
    else if (/\.(js|mjs)$/.test(entry.name)) files.push(target);
  }
}
for (const base of [path.join(ROOT, "web"), path.join(ROOT, "tests"), path.join(REPO, "web")]) collect(base);
files.sort();
const failures = [];
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) failures.push({ file: path.relative(REPO, file), error: result.stderr || result.stdout });
}
if (failures.length) {
  console.error(JSON.stringify(failures, null, 2));
  process.exit(1);
}
console.log(`JavaScript syntax: PASS — ${files.length}/${files.length} files`);
