# Full-version immutable data cache

The four baseline inputs remain in the repository-root `data/raw/` and are read-only. Phase 2 downloads are frozen under this directory by source ID, with `manifest.json` recording request/final URLs, retrieval UTC, content type, byte count and SHA-256.

Current pinned inputs:

- `etopo_china/etopo1_china_17_55N_72_136E_stride5.csv`: NOAA ETOPO1 17–55°N, 72–136°E, stride 5, altitude in metres.
- `natural_earth_hydro/ne_50m_lakes.geojson` and `ne_50m_rivers_lake_centerlines.geojson`: Natural Earth v5.1.2, public domain, WGS84 degrees.

The original response bytes and manifests are committed so offline deterministic rebuilds need no network. Normal fetches reuse them; integrity checks reject cache/manifest mismatches. Later downloads must use the same provenance rules.
