import { getExplorerField, selectExplorerRows } from "./explorerCore.js";

export const EXPLORER_CSV_TYPE = "text/csv;charset=utf-8";
export const EXPLORER_STABLE_ID_HEADER = "稳定行 ID（row.id）";
const FORMULA_TEXT = /^\s*[=+\-@]/u;
const EXPORT_LABELS = new Map([
  ["id", "Natural Earth 稳定 ID"],
  ["province_id", "省级 adcode"],
  ["official_adcode", "审核行政区 adcode"],
]);

function csvText(value) {
  if (value == null || (typeof value === "number" && !Number.isFinite(value))) return "";
  const text = String(value);
  const safe = FORMULA_TEXT.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function csvValue(value, definition) {
  if (definition.type === "number") return Number.isFinite(value) ? String(value) : "";
  return csvText(value);
}

export function explorerExportFilename(level) {
  const token = typeof level?.id === "string" && /^[a-z0-9_-]+$/.test(level.id) ? level.id : "records";
  return `chinaciv-explorer-${token}.csv`;
}

export function buildExplorerExport(level, state, rows = selectExplorerRows(level, state)) {
  const definitions = state.columns.map((key) => getExplorerField(level, key)).filter(Boolean);
  const headings = definitions.map((definition) => `${EXPORT_LABELS.get(definition.key) || definition.label}${definition.unit ? ` · ${definition.unit}` : ""}（${definition.key}）`);
  const records = [
    [EXPLORER_STABLE_ID_HEADER, ...headings],
    ...rows.map((row) => [row.id, ...definitions.map((definition) => ({ value: row.v[definition.key], definition }))]),
  ];
  const lines = records.map((record, recordIndex) => record.map((value, columnIndex) => {
    if (recordIndex === 0 || columnIndex === 0) return csvText(value);
    return csvValue(value.value, value.definition);
  }).join(","));
  return {
    csv: `\uFEFF${lines.join("\r\n")}\r\n`,
    filename: explorerExportFilename(level), rowCount: rows.length,
    columns: ["row.id", ...definitions.map((definition) => definition.key)],
  };
}

export function downloadExplorerExport(result, doc = document, urlApi = URL) {
  const blob = new Blob([result.csv], { type: EXPLORER_CSV_TYPE });
  const url = urlApi.createObjectURL(blob);
  const anchor = doc.createElement("a");
  anchor.href = url;
  anchor.download = result.filename;
  anchor.hidden = true;
  try {
    doc.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => urlApi.revokeObjectURL(url), 0);
  }
}
