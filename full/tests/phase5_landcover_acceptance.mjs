// Unified Phase 5F–5S/5U/5V/5W acceptance entry. --fixture is metadata-only and never launches a browser.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stages } from "./phase5_landcover_stages/index.mjs";
import { CITY_STYLE_CHECK_CALLS } from "./phase5_landcover_city.mjs";
import { runLandcoverAcceptance } from "./phase5_landcover_core.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
if (args.includes("--fixture")) {
  const rows = [];
  for (const { config } of stages) {
    const source = await readFile(path.join(ROOT, "tests", config.stageModule), "utf8");
    const stageCheckCalls = (source.match(/\bcheck\s*\(/g) || []).length;
    rows.push({
      phase: config.phase, expectedAssertions: config.expectedAssertions,
      stageCheckCalls, sharedCityCheckCalls: CITY_STYLE_CHECK_CALLS[config.cityStyle],
      staticCheckCalls: stageCheckCalls + CITY_STYLE_CHECK_CALLS[config.cityStyle],
      stageModule: config.stageModule,
    });
  }
  if (args.includes("--json")) console.log(JSON.stringify(rows, null, 2));
  else for (const row of rows) console.log(`${row.phase}: ${row.expectedAssertions} assertions; ${row.staticCheckCalls} static check calls; ${row.stageModule}`);
} else {
  const index = args.indexOf("--phase");
  const requested = index >= 0 ? args[index + 1]?.toLowerCase().replace(/^phase/, "") : "5w";
  const selected = requested === "all" ? stages : stages.filter(({ config }) => config.phase === requested);
  if (!selected.length || !["all", ...stages.map(({ config }) => config.phase)].includes(requested)) {
    throw new Error(`Usage: node tests/phase5_landcover_acceptance.mjs --phase <${stages.map(({ config }) => config.phase).join("|")}|all> | --fixture [--json]`);
  }
  for (const stage of selected) await runLandcoverAcceptance(stage.config, stage.run);
}
