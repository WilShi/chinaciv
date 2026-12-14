// Literature corpus validation: every published work has an original text, summary and source.
export function validateLiteratureCollection(collection) {
  const errors = [];
  for (const key of ["id", "title", "version"]) if (!collection?.[key]) errors.push("collection missing " + key);
  const sources = new Set((collection?.sources || []).map((s) => s.id));
  if (!sources.size) errors.push("collection has no sources");
  for (const source of collection?.sources || []) {
    if (!source.id || !source.title || !source.url || !source.license) errors.push("incomplete source/license: " + source.id);
    if (source.url && !/^https:\/\//.test(source.url)) errors.push("source must use HTTPS: " + source.url);
  }
  if (!Array.isArray(collection?.works) || !collection.works.length) errors.push("collection works must be non-empty");
  if (collection.expectedCount != null && collection.works?.length !== collection.expectedCount) errors.push("expected " + collection.expectedCount + " works, found " + collection.works?.length);
  const ids = new Set();
  for (const work of collection?.works || []) {
    if (!work.id || ids.has(work.id)) errors.push("duplicate/missing work id: " + work.id);
    ids.add(work.id);
    for (const key of ["title", "text", "summary", "kind"]) if (!work[key]) errors.push(work.id + " missing " + key);
    if (!Array.isArray(work.sources) || !work.sources.length) errors.push(work.id + " has no sources");
    for (const ref of work.sources || []) if (!sources.has(ref)) errors.push(work.id + " unknown source " + ref);
  }
  return errors;
}
export async function loadLiteratureCollections(ids = []) {
  return Promise.all(ids.map(async (id) => {
    const response = await fetch("data/literature/" + id + ".json", { cache: "no-cache" });
    if (!response.ok) throw new Error("literature collection unavailable: " + id + " (" + response.status + ")");
    const collection = await response.json(), errors = validateLiteratureCollection(collection);
    if (errors.length) throw new Error(id + ": " + errors.join("\n"));
    return collection;
  }));
}
