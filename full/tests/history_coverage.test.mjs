import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeCoverage, eventTimeline, routePoints, TRANSPORT_ROUTES, transportRoute } from "../web/js/ext/history/coverage.js";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "web/data/history/manifest.json"), "utf8"));
const eras = manifest.eras.map((id) => JSON.parse(fs.readFileSync(path.join(ROOT, "web/data/history/eras", id + ".json"), "utf8")));
const literature = (manifest.literature || []).map((id) => JSON.parse(fs.readFileSync(path.join(ROOT, "web/data/literature", id + ".json"), "utf8")));
const data = { eras, literature };

test("coverage counts every era and sums totals", () => {
  const cov = computeCoverage(data);
  assert.equal(cov.rows.length, eras.length);
  assert.equal(cov.totals.people, eras.reduce((n, e) => n + e.people.length, 0));
  assert.equal(cov.totals.events, eras.reduce((n, e) => n + e.events.length, 0));
  assert.equal(cov.totals.anecdotes, eras.reduce((n, e) => n + (e.anecdotes || []).length, 0));
  assert.equal(cov.totals.topics, eras.reduce((n, e) => n + (e.topics || []).length, 0));
  assert.ok(cov.totals.people >= 600, "people target reached");
  assert.ok(cov.totals.topics >= 13, "topic list complete");
});

test("coverage flags schematic maps and empty collections honestly", () => {
  const cov = computeCoverage(data);
  for (const row of cov.rows) {
    const era = eras.find((e) => e.id === row.eraId);
    assert.equal(row.schematicMap, era.map.src === "schematic");
    assert.equal(row.uncovered.anecdotes, (era.anecdotes || []).length === 0);
    assert.equal(row.uncovered.topics, (era.topics || []).length === 0);
    assert.ok(row.approximatePeople <= row.people);
    assert.ok(row.detailedEvents <= row.events);
  }
});

test("coverage lists literature collections with work counts", () => {
  const cov = computeCoverage(data);
  assert.equal(cov.literatureCollections.length, literature.length);
  for (const c of cov.literatureCollections) {
    const src = literature.find((x) => x.id === c.id);
    assert.equal(c.works, src.works.length);
  }
});

test("eventTimeline returns ordered process steps", () => {
  const era = eras.find((e) => e.events.some((ev) => ev.process?.length));
  const ev = era.events.find((x) => x.process?.length);
  const tl = eventTimeline(ev);
  assert.equal(tl.length, ev.process.length);
  tl.forEach((s, i) => { assert.equal(s.index, i); assert.ok(s.title); assert.ok(s.dateLabel); });
  assert.deepEqual(eventTimeline(null), []);
});

test("routePoints dedupes and resolves event process locations", () => {
  const era = eras.find((e) => e.events.some((ev) => ev.process?.some((s) => s.locations?.length)));
  const ev = era.events.find((x) => x.process?.some((s) => s.locations?.length));
  const pts = routePoints(era, { kind: "event", id: ev.id });
  assert.ok(pts.length >= 1);
  assert.equal(new Set(pts.map((p) => p.id)).size, pts.length, "deduped");
  for (const p of pts) assert.ok(Array.isArray(p.coordinates) && p.coordinates.length === 2);
});

test("routePoints resolves person locations", () => {
  const era = eras.find((e) => e.people.some((p) => p.locations?.length));
  const p = era.people.find((x) => x.locations?.length);
  const pts = routePoints(era, { kind: "person", id: p.id });
  assert.ok(pts.length >= 1);
});

test("transport routes are schematic with valid coordinates", () => {
  assert.ok(TRANSPORT_ROUTES.length >= 2);
  for (const r of TRANSPORT_ROUTES) {
    assert.ok(r.points.length >= 3);
    assert.ok(r.note.includes("示意"));
    for (const p of r.points) assert.ok(Array.isArray(p.coordinates) && p.coordinates.length === 2 && p.coordinates.every(Number.isFinite));
  }
  assert.equal(transportRoute("grand-canal").id, "grand-canal");
  assert.equal(transportRoute("nope"), null);
});
