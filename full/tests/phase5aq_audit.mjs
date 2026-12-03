import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALIASES, ICON_IDS, hasIcon } from "../web/js/icons.js";
import { citizenKind } from "../web/js/render/art/people.js";
import { INDUSTRY, industryIcon } from "../web/js/ext/cityView/model.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PREFIXES = "y|r|i|l|g|m|w|t|d|c";
const literalPattern = new RegExp(`(["'\`])((?:${PREFIXES})-[A-Za-z0-9_-]+)\\1`, "g");

async function filesBelow(directory, extension) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await filesBelow(file, extension));
    else if (entry.name.endsWith(extension)) files.push(file);
  }
  return files;
}

function withoutComments(source) {
  let result = "", quote = "", escaped = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i], next = source[i + 1];
    if (quote) {
      result += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      result += char;
    } else if (char === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i++;
      result += "\n";
    } else if (char === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i++;
      i++;
    } else result += char;
  }
  return result;
}

const unique = (rows) => [...new Set(rows.map((row) => row.id))].sort();
const data = async (name) => JSON.parse(await readFile(path.join(ROOT, "web", "data", `${name}.json`), "utf8"));

export async function auditProductionIconReferences() {
  const canonicalIds = ICON_IDS.filter((id) => !(id in ALIASES));
  const files = (await filesBelow(path.join(ROOT, "web", "js"), ".js"))
    .filter((file) => file !== path.join(ROOT, "web", "js", "icons.js"));
  files.push(path.join(ROOT, "web", "index.html"));
  const occurrences = [];
  for (const file of files.sort()) {
    const source = withoutComments(await readFile(file, "utf8"));
    for (const match of source.matchAll(literalPattern)) {
      const id = match[2];
      occurrences.push({ id, file: path.relative(ROOT, file), kind: id.startsWith("c-") ? "citizen" : hasIcon(id) ? id in ALIASES ? "alias" : "canonical" : "missing" });
    }
  }
  const byKind = (kind) => unique(occurrences.filter((row) => row.kind === kind));
  const unresolvedCitizens = byKind("citizen").filter((id) => !citizenKind(id));

  const [nation, resources, lenses, districts] = await Promise.all(["nation", "resources", "lenses", "districts"].map(data));
  const dynamic = [];
  const add = (family, id, fallback, source) => dynamic.push({ family, id, fallback, source, resolved: hasIcon(id) });
  nation.yields.forEach((item) => add("yield", item.icon || `y-${item.key}`, item.emoji || "•", `nation.yields.${item.key}`));
  resources.types.forEach((item) => add("resource", item.icon || `r-${item.id}`, item.emoji || "map resource disk", `resources.types.${item.id}`));
  lenses.lenses.forEach((item) => add("lens", item.icon, item.emoji || "•", `lenses.lenses.${item.id}`));
  lenses.groups.forEach((item) => add("lens-group", item.icon || `g-${item.id}`, item.icon ? item.emoji || "•" : "•", `lenses.groups.${item.id}`));
  Object.keys(INDUSTRY).forEach((key) => add("industry", industryIcon(key), "•", `cityView INDUSTRY.${key}`));
  districts.catalog.forEach((item) => add("district", item.icon || `d-${item.id}`, item.emoji || " district fallback", `districts.catalog.${item.id}`));

  const report = {
    phase: "Phase 5AQ",
    scope: ["web/js/**/*.js (excluding the icon registry itself)", "web/index.html", "production JSON values consumed by dynamic icon-key builders"],
    registry: { canonical: canonicalIds.length, aliases: Object.keys(ALIASES).length, total: ICON_IDS.length },
    static: {
      files: files.length,
      occurrences: occurrences.length,
      canonicalUnique: byKind("canonical").length,
      aliasUnique: byKind("alias").length,
      citizenRendererUnique: byKind("citizen").length,
      canonicalIds: byKind("canonical"),
      aliasIds: byKind("alias"),
      citizenRendererIds: byKind("citizen"),
      missing: occurrences.filter((row) => row.kind === "missing"),
      unresolvedCitizens,
    },
    dynamic: {
      references: dynamic.length,
      resolvedReferences: dynamic.filter((row) => row.resolved).length,
      explicitFallbackReferences: dynamic.filter((row) => !row.resolved && Boolean(row.fallback)).length,
      resolvedUnique: unique(dynamic.filter((row) => row.resolved)).length,
      explicitFallbacks: dynamic.filter((row) => !row.resolved),
      unresolvedWithoutFallback: dynamic.filter((row) => !row.resolved && !row.fallback),
      rows: dynamic,
    },
    occurrences,
  };
  report.pass = report.static.missing.length === 0 && unresolvedCitizens.length === 0 && report.dynamic.unresolvedWithoutFallback.length === 0
    && Object.entries(ALIASES).every(([alias, target]) => hasIcon(alias) && hasIcon(target));
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await auditProductionIconReferences();
  const out = path.resolve(process.env.CHINACIV_OUT || path.join(ROOT, "out"), "progress", "phase5aq");
  await mkdir(out, { recursive: true });
  const file = path.join(out, "phase5aq-reference-audit.json");
  await writeFile(file, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ file, pass: report.pass, registry: report.registry, static: { ...report.static, canonicalIds: undefined, aliasIds: undefined, citizenRendererIds: undefined, occurrences: undefined }, dynamic: { ...report.dynamic, rows: undefined } }, null, 2));
  if (!report.pass) process.exitCode = 1;
}
