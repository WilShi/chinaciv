export const PEDIA_PAGES = Object.freeze([
  { name: "关于本图", slug: "about", aliases: ["About this map"] },
  { name: "核心指标", slug: "yields", aliases: ["Yields"] },
  { name: "省级区域", slug: "states", aliases: ["States"] },
  { name: "地形与网格", slug: "terrain", aliases: ["Terrain"] },
  { name: "数据透镜", slug: "lenses", aliases: ["Lenses"] },
  { name: "资源与设施", slug: "resources", aliases: [] },
  { name: "物理事件", slug: "events", aliases: [] },
  { name: "高级模块", slug: "modules", aliases: [] },
  { name: "来源", slug: "sources", aliases: ["Sources"] },
].map((page) => Object.freeze({ ...page, aliases: Object.freeze(page.aliases) })));

const byReference = new Map(PEDIA_PAGES.flatMap((page) => [page.name, page.slug, ...page.aliases].map((value) => [value, page])));

export function resolvePediaPage(value) {
  return typeof value === "string" && value.length > 0 && value === value.trim() ? byReference.get(value) || null : null;
}

export function parsePediaPage(value) {
  return resolvePediaPage(value)?.slug || null;
}

export function formatPediaPage(value) {
  return parsePediaPage(value);
}

export function normalizePediaHash(hash) {
  const original = String(hash || "").replace(/^#/, "");
  const params = new URLSearchParams(original);
  const values = params.getAll("page");
  if (!values.length) return { hash: original ? `#${original}` : "", slug: null, valid: true };
  const slug = values.length === 1 ? parsePediaPage(values[0]) : null;
  if (slug && values[0] === slug) return { hash: original ? `#${original}` : "", slug, valid: true };
  if (slug) params.set("page", slug);
  else params.delete("page");
  const serialized = params.toString();
  return { hash: serialized ? `#${serialized}` : "", slug, valid: Boolean(slug) };
}

export function sourceFileModel(file) {
  return {
    file: file.file,
    url: file.url,
    finalUrl: file.final_url || null,
    bytes: `${file.bytes.toLocaleString()} bytes`,
    sha256: file.sha256,
    retrieved: file.retrieved ?? "null / 未记录",
    contentType: file.content_type ?? "null / 未记录",
    provenance: file.retrieval_provenance || "未记录",
    reusedFromCache: file.reused_from_cache || null,
  };
}
