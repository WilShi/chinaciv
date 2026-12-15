// History content loading and structural validation. Product text, sources and uncertainty are data,
// not hard-coded claims. Invalid references fail closed instead of rendering as facts.
// Gate G4 contract: optional era-level "anecdotes" (典故) and "topics" (专题) arrays plus optional person "relations".
// Absent or empty arrays are valid: eras simply show an honest not-collected state until content is authored.
export const RELATION_TYPES = ["师承", "家族", "交游", "政治", "军事", "外交"];
const CROSS_ERA_REF = /^([^/\s]+)\/([^/\s]+)$/; // "era-id/person-id" or "era-id/event-id"
const nonEmpty = (value) => typeof value === "string" && value.trim().length > 0;
export function validateHistoryData(data) {
  const errors = [];
  if (!data || data.version !== 1) errors.push("version must be 1");
  if (!Array.isArray(data?.eras) || !data.eras.length) errors.push("eras must be non-empty");
  for (const era of data?.eras || []) {
    const prefix = "era " + (era.id || "<missing>");
    for (const key of ["id", "name", "displayYears"]) if (!era[key]) errors.push(prefix + " missing " + key);
    if (!Number.isInteger(era.start) || !Number.isInteger(era.end) || era.start > era.end) errors.push(prefix + " invalid chronology");
    if (!era.summary?.child || !era.summary?.adult) errors.push(prefix + " requires child and adult summaries");
    if (!era.map?.src || !era.map?.alt || !era.map?.credit) errors.push(prefix + " incomplete map provenance");
    const sources = new Set((era.sources || []).map((s) => s.id));
    if (!sources.size) errors.push(prefix + " has no sources");
    for (const s of era.sources || []) {
      if (!s.id || !s.title || !s.url || !s.license) errors.push(prefix + " incomplete source/license");
      if (s.url && !/^https:\/\//.test(s.url)) errors.push(prefix + " source must use HTTPS: " + s.url);
    }
    const locations = new Set((era.locations || []).map((l) => l.id));
    for (const l of era.locations || []) {
      if (!l.id || !l.name || !Array.isArray(l.coordinates) || l.coordinates.length !== 2) errors.push(prefix + " invalid location " + l.id);
      if (l.coordinates?.some((v) => typeof v !== "number" || !Number.isFinite(v))) errors.push(prefix + " invalid coordinates " + l.id);
    }
    for (const collection of ["events", "people", "works", "anecdotes", "topics"]) {
      if (era[collection] != null && !Array.isArray(era[collection])) { errors.push(prefix + " " + collection + " must be an array"); continue; }
      const rows = era[collection] || [];
      const ids = new Set();
      for (const row of rows) {
        if (!row.id || ids.has(row.id)) errors.push(prefix + " duplicate/missing id in " + collection + ": " + row.id);
        ids.add(row.id);
        if (!row.title && !row.name) errors.push(prefix + " missing title/name in " + collection + ": " + row.id);
        if (!row.summary) errors.push(prefix + " missing summary in " + collection + ": " + row.id);
        if (!Array.isArray(row.sources) || !row.sources.length) errors.push(prefix + " no source refs in " + collection + ": " + row.id);
        for (const ref of row.sources || []) if (!sources.has(ref)) errors.push(prefix + " unknown source ref " + ref + " in " + row.id);
      }
    }
    for (const person of era.people || []) {
      for (const id of person.works || []) if (!(era.works || []).some((w) => w.id === id)) errors.push(prefix + " unknown work " + id + " in " + person.id);
      for (const id of person.locations || []) if (!locations.has(id)) errors.push(prefix + " unknown location " + id + " in " + person.id);
    }
    for (const event of era.events || []) {
      for (const id of event.locations || []) if (!locations.has(id)) errors.push(prefix + " unknown location " + id + " in " + event.id);
      for (const id of event.people || []) if (!(era.people || []).some((p) => p.id === id)) errors.push(prefix + " unknown person " + id + " in " + event.id);
    }
    const personIds = new Set((era.people || []).map((p) => p.id)), eventIds = new Set((era.events || []).map((e) => e.id));
    for (const person of era.people || []) {
      if (person.relations === undefined) continue;
      if (!Array.isArray(person.relations)) { errors.push(prefix + " relations must be an array in " + person.id); continue; }
      person.relations.forEach((relation, index) => {
        const label = "relation " + index + " of " + person.id;
        if (!relation || typeof relation !== "object") { errors.push(prefix + " invalid " + label); return; }
        if (!RELATION_TYPES.includes(relation.type)) errors.push(prefix + " invalid relation type " + relation.type + " in " + label + " (expected " + RELATION_TYPES.join("/") + ")");
        if (!nonEmpty(relation.note)) errors.push(prefix + " missing relation note in " + label);
        const target = relation.with;
        if (!nonEmpty(target)) { errors.push(prefix + " missing relation target in " + label); return; }
        const cross = CROSS_ERA_REF.exec(target);
        if (cross) {
          const targetEra = (data.eras || []).find((item) => item.id === cross[1]);
          if (!targetEra) errors.push(prefix + " unknown era " + cross[1] + " in " + label + " (" + target + ")");
          else if (!(targetEra.people || []).some((p) => p.id === cross[2])) errors.push(prefix + " unknown relation person " + target + " in " + label);
          else if (targetEra.id === era.id && cross[2] === person.id) errors.push(prefix + " self relation in " + label);
        } else if (!personIds.has(target)) errors.push(prefix + " unknown relation person " + target + " in " + label);
        else if (target === person.id) errors.push(prefix + " self relation in " + label);
      });
    }
    for (const anecdote of era.anecdotes || []) {
      const label = "anecdote " + anecdote.id;
      if (!nonEmpty(anecdote.origin)) errors.push(prefix + " missing origin (原始出处) in " + label);
      for (const key of ["people", "events"]) if (anecdote[key] != null && !Array.isArray(anecdote[key])) errors.push(prefix + " " + key + " must be an array in " + label);
      const people = Array.isArray(anecdote.people) ? anecdote.people : [], events = Array.isArray(anecdote.events) ? anecdote.events : [];
      if (!people.length && !events.length) errors.push(prefix + " needs people and/or events refs in " + label);
      for (const id of people) if (!personIds.has(id)) errors.push(prefix + " unknown person " + id + " in " + label);
      for (const id of events) if (!eventIds.has(id)) errors.push(prefix + " unknown event " + id + " in " + label);
    }
    for (const topic of era.topics || []) {
      const label = "topic " + topic.id;
      if (!Array.isArray(topic.eraIds) || !topic.eraIds.length || topic.eraIds.some((id) => !nonEmpty(id))) errors.push(prefix + " requires non-empty eraIds in " + label);
      const events = Array.isArray(topic.eventIds) ? topic.eventIds : [];
      if (!events.length) errors.push(prefix + " requires eventIds in " + label);
      for (const id of events) {
        const cross = CROSS_ERA_REF.exec(String(id));
        if (!cross) { if (!eventIds.has(id)) errors.push(prefix + " unknown event " + id + " in " + label); continue; }
        const targetEra = (data.eras || []).find((item) => item.id === cross[1]);
        if (!targetEra) errors.push(prefix + " unknown era " + cross[1] + " in " + label + " (" + id + ")");
        else if (!(targetEra.events || []).some((e) => e.id === cross[2])) errors.push(prefix + " unknown event " + id + " in " + label);
      }
    }
  }
  return errors;
}
export function validatePeopleCoverage(data, requiredPeople = {}) {
  const errors = [];
  for (const era of data.eras || []) {
    const target = requiredPeople[era.id];
    if (!target) continue;
    if ((era.people || []).length < target) errors.push(era.id + " requires at least " + target + " people, found " + (era.people || []).length);
    for (const person of era.people || []) {
      if (!Array.isArray(person.categories) || !person.categories.length) errors.push(era.id + "/" + person.id + " needs categories for the expanded people directory");
    }
  }
  return errors;
}
export function validateAnecdoteCoverage(data, requiredAnecdotes = {}) {
  const errors = [];
  for (const era of data.eras || []) {
    const target = requiredAnecdotes[era.id];
    if (!target) continue;
    if ((era.anecdotes || []).length < target) errors.push(era.id + " requires at least " + target + " anecdotes, found " + (era.anecdotes || []).length);
  }
  return errors;
}
import { loadLiteratureCollections } from "./literature.js";
export function validateEventNarratives(data, requiredEvents = {}, requiredDetailedEvents = {}) {
  const errors = [];
  const detailed = (e) => !!(e.background && e.causes?.length && e.process?.length && e.turningPoints?.length && e.outcomes?.length && e.longTermImpact && e.differentAccounts?.length);
  for (const era of data.eras || []) {
    const total = requiredEvents[era.id], detailedTarget = requiredDetailedEvents[era.id];
    if (total && (era.events || []).length < total) errors.push(era.id + " requires at least " + total + " events, found " + (era.events || []).length);
    if (detailedTarget && (era.events || []).filter(detailed).length < detailedTarget) errors.push(era.id + " requires at least " + detailedTarget + " detailed events, found " + (era.events || []).filter(detailed).length);
    for (const event of era.events || []) {
      if (!detailed(event)) continue;
      if (!Array.isArray(event.topics) || !event.topics.length) errors.push(era.id + "/" + event.id + " detailed event needs topics");
      for (const step of event.process) {
        if (!step.dateLabel || !step.title || !step.detail || !Array.isArray(step.locations)) errors.push(era.id + "/" + event.id + " incomplete process step");
      }
    }
  }
  return errors;
}
export async function loadHistoryAliases(url = "data/history/aliases.json") {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw new Error("history aliases unavailable: " + response.status);
  return response.json();
}
export async function loadHistoryData(url = "data/history/manifest.json") {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw new Error("history manifest unavailable: " + response.status);
  const manifest = await response.json();
  const eras = await Promise.all((manifest.eras || []).map(async (id) => {
    const response = await fetch("data/history/eras/" + id + ".json", { cache: "no-cache" });
    if (!response.ok) throw new Error("history era unavailable: " + id + " (" + response.status + ")");
    return response.json();
  }));
  const data = { version: 1, eras, literature: await loadLiteratureCollections(manifest.literature || []) }, errors = validateHistoryData(data);
  if (manifest.requiredEras) {
    const present = new Set(eras.map((era) => era.id));
    for (const id of manifest.requiredEras) if (!present.has(id)) errors.push("required era missing: " + id);
  }
  errors.push(...validatePeopleCoverage(data, manifest.requiredPeople || {}));
  errors.push(...validateEventNarratives(data, manifest.requiredEvents || {}, manifest.requiredDetailedEvents || {}));
  errors.push(...validateAnecdoteCoverage(data, manifest.requiredAnecdotes || {}));
  if (errors.length) throw new Error(errors.join("\n"));
  return data;
}
