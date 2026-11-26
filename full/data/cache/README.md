# Full-version data cache

Phase 1 reads the task-supplied immutable files in the repository-root `data/raw/` directory. It performs no downloads and does not alter that cache. Any later downloads belong here, in a separate per-source directory with URL, retrieval time, byte count and SHA-256 provenance. Cache contents are not committed.
