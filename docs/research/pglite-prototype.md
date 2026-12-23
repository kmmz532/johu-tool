# PGlite prototype

Status: historical isolated prototype retained for regression testing; PGlite is now integrated into the main Database Studio engine selector.

## Purpose

Validate the real PostgreSQL WASM runtime before integrating it with the product's database records, result rendering, import/export, and cancellation model.

The prototype lives at `/experiments/pglite/` and deliberately does not modify the existing SQLite data store.

## Current implementation

- PGlite `0.6.3` loaded in a module Worker from jsDelivr.
- One IndexedDB VFS database per experiment key (`idb://`).
- Multi-statement SQL through `PGlite.exec()`.
- PostgreSQL field metadata, affected row counts, command tags, booleans, timestamps, bigint and bytea values are normalized at the Worker boundary.
- Database directory export through `dumpDataDir('gzip')`.
- Browser tests cover multi-statement execution and reload persistence.

## Integration status

PGlite 0.6.3 is integrated into the main Database Studio Worker. The main app supports IndexedDB persistence, PostgreSQL SQL execution, public-schema table browsing, CSV/JSON row import, native tar.gz backup and restore via `dumpDataDir` / `loadDataDir`, and per-database Web Locks ownership. Safe SQL cancellation remains unavailable and is disabled in the UI. The main integration is covered by `tests/pglite.spec.cjs`.

## Remaining validation

- PGlite is a single-connection database. A single Worker must own each session; sharing across tabs requires the PGlite multi-tab Worker model or an explicit single-owner policy.
- IndexedDB FS loads the database files into memory on startup and flushes changed files after queries. It is not equivalent to sql.js exporting one SQLite file.
- Worker termination is not yet a safe cancellation strategy for PGlite. The current product's snapshot/terminate/restore flow is SQLite-specific. PGlite must either implement a safe query cancellation strategy or advertise cancellation as unsupported.
- Native PGlite data-directory dumps are not SQLite files. Export/import UI must label and handle the engine-specific format.
- Existing SQL UI expects simple result sets. PostgreSQL types such as NUMERIC, BIGINT, JSONB, arrays, BYTEA and timestamps need lossless normalization and suitable rendering.
- SQL dialect and system catalog queries differ from SQLite. Schema/table browsing must use the adapter rather than hard-coded sqlite_master queries.

## Next validation

1. Verify the prototype on Chromium, Firefox and Safari, including IndexedDB persistence and quota errors.
2. Measure cold startup, warm startup, simple query flush, bulk insert, and dump time with 1 MB / 10 MB / 100 MB datasets.
3. Test tab contention and recovery after closing the owning tab.
4. Design PGlite cancellation without terminating a worker mid-write.
5. Only then expose PostgreSQL as a selectable engine in the main application.
