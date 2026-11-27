# Full-version immutable data cache

The four baseline inputs remain in repository-root `data/raw/` and are read-only. Phase 2 and Phase 3 downloads are frozen under this directory by source ID, with `manifest.json` recording request/final URLs, retrieval UTC, content type, byte count and SHA-256.

Current pinned inputs:

- `etopo_china/etopo1_china_17_55N_72_136E_stride5.csv`: NOAA ETOPO1 17–55°N, 72–136°E, stride 5, altitude in metres.
- `natural_earth_hydro/ne_50m_lakes.geojson` and `ne_50m_rivers_lake_centerlines.geojson`: Natural Earth v5.1.2, public domain, WGS84 degrees.
- `wri_power/globalpowerplantdatabasev130.zip`: WRI Global Power Plant Database formal v1.3.0 release, CC BY 4.0; capacity MW and generation GWh.
- `usgs_mrds/mrds-csv.zip`: USGS MRDS frozen mutable-source snapshot; mineral deposit/site coordinates and attributes, not mine production.
- `natural_earth_transport/ne_10m_roads.geojson` and `ne_10m_railroads.geojson`: Natural Earth v5.1.2 generalized 1:10m line work, public domain, WGS84 degrees.
- `ourairports/airports.csv`: frozen OurAirports public-domain snapshot; coordinates in degrees and elevation in feet.
- `caac_2024/caac_2024_airport_throughput.xlsx`: official CAAC 2024 airport throughput workbook; passenger journeys, cargo/mail metric tonnes and aircraft movements. Public official tabulation; no blanket open-data licence is assumed.
- `usgs_earthquakes/usgs_earthquakes_2020_2024_m4_5_china_window.csv`: fixed USGS catalogue query for M≥4.5, 2020-01-01 through the exclusive 2025-01-01 end, in the China window; depth kilometres and event-published magnitude scales.

The original response bytes and manifests are committed so deterministic offline rebuilds need no network. Normal fetches reuse them; processing and integrity checks reject cache/manifest mismatches. `python3 -m pipeline all --offline` verifies every required cached file before processing. The integration test hashes every root raw and full-cache file before and after two independent builds to prove that neither location changes.
