# Database engine boundary

Status: implementation contract. SQLite/sql.js, PostgreSQL/PGlite and MariaDB/lite4mariadb adapters are integrated into the main Worker and return an engine-neutral presentation result.

## Design rule

The UI talks to a database session through Worker RPC. It must not import an engine package, hold an engine connection, or depend on an engine's native result object. The current Worker wraps sql.js in a SQLite adapter exposing execute/listTables/readTable/export/importRows and capability metadata. Engine selection belongs to database creation/opening, not to individual SQL statements.

Separate three concerns:

1. **Engine adapter** — SQL dialect, connection lifecycle, query execution, schema introspection and engine-native values.
2. **Persistence adapter** — durable storage, database identity, import/export and flush/checkpoint behavior.
3. **Presentation model** — common columns/rows/error/status for the existing SQL editor and result table.

Do not force every engine into identical SQL or file semantics. A capability must be explicit when an engine cannot support an operation.

## Session contract

A session is created for one database record and exposes:

- `open(record)` / `close()`
- `execute(sql, options)` → ordered statement results
- `listTables()`
- `readTable(name, limit)`
- `export()` and `import(bytes)` only when the engine supports a portable native format
- `dispose()`

The presentation result is:

```js
{
  columns: [{ name, type? }],
  rows: [/* row arrays in column order */],
  affectedRows?: number,
  rowCount?: number,
  command?: string
}
```

The SQLite adapter currently supplies column names and row values. It may omit fields such as affectedRows and command when the engine API does not expose them reliably. PGlite can supply PostgreSQL field type IDs, affectedRows, rowCount and command tags. The UI must treat these fields as optional.

Values may include null, booleans, numbers, strings, dates, decimal/bigint representations and binary data. The adapter must normalize values without silently losing precision. Large integer and decimal values should be rendered as strings when JS Number cannot represent them exactly. Binary values remain typed bytes until presentation/export.

Errors should preserve a useful message and, where available, engine code, SQL state and statement position. UI code must not parse vendor-specific error strings to infer behavior.

## Worker RPC

The UI sends typed requests with monotonically increasing IDs. Worker responses contain either a result or a serializable error. Transfer large ArrayBuffers instead of cloning them where ownership can be transferred safely.

Worker responsibilities:
- load and initialize the chosen engine;
- serialize requests for a session unless the engine explicitly supports safe concurrency;
- execute SQL and introspection;
- own engine-native connections and buffers;
- return normalized presentation results.

UI responsibilities:
- render DOM and status;
- manage database metadata and user-visible names;
- coordinate browser file pickers/downloads;
- update persistence metadata;
- handle keyboard and accessibility behavior.

Never pass DOM objects, functions, Error instances, engine connections or arbitrary class instances through postMessage.

## Cancellation

Cancellation is engine-specific and exposed as a capability, not assumed from SQL syntax.

- sql.js executes synchronously. Current strategy: terminate the Worker and restore a snapshot taken before execution. The snapshot can be expensive and blocks cancellation until it is ready.
- PGlite and lite4mariadb run WASM work in nested Workers. Neither integrated adapter exposes safe cancellation; the UI keeps Stop disabled rather than terminating a worker during a write.
- DuckDB-Wasm has an asynchronous Worker-backed API. Prefer its documented interrupt/cancel mechanism if available in the selected version; otherwise use worker termination only with a tested recovery strategy.

The UI must distinguish preparing, running, cancelling, restoring and failed-to-restore states. Never report cancellation as successful until the session is usable again.

## Persistence

Persistence is independent of the engine:

- SQLite/sql.js today: export a complete SQLite byte snapshot and store it in IndexedDB. Simple but O(database size) per save and extra memory.
- SQLite official WASM: prototype OPFS VFS in a Worker. Evaluate VFS trade-offs, cross-tab locking, browser support and hosting headers before migration.
- PGlite: use IndexedDB VFS as the compatibility-first path; evaluate OPFS AHP only where browser support is acceptable. Its IndexedDB FS loads files into memory and flushes modified files after queries, so this is not equivalent to page-level incremental persistence.
- MariaDB/lite4mariadb: use its IDBFS-backed `idb://` directory and explicit `persist()`; isolate each database with Web Locks. The pthread build requires SharedArrayBuffer and cross-origin isolation. GitHub Pages does not configure response headers, so the app Service Worker adds COOP and COEP: credentialless to controlled navigations.
- DuckDB-Wasm: evaluate OPFS-backed database files and explicit `CHECKPOINT` semantics; treat external CSV/Parquet files as registered data assets, not automatically as tables inside the database.

Database metadata should eventually include `engineId`, `engineVersion`, `storageKind`, `storageKey` and a schema version. Legacy records without engine metadata are SQLite. A file extension is not a reliable engine identifier.

## Capability declaration

Expose capabilities such as:

- `supportsTransactions`
- `supportsCancel`
- `supportsNativeImportExport`
- `supportsSchemaIntrospection`
- `supportsTablePreview`
- `supportsCsvImport`
- `supportsParquetRead`
- `supportsOpfs`

Hide or disable unavailable operations with a short reason. Do not claim a common operation works when the adapter only approximates it.

## Engine roles

| Engine | Role | Persistence candidate | Important distinction |
| --- | --- | --- | --- |
| SQLite WASM | General embedded relational DB | OPFS | SQLite file compatibility matters. |
| PGlite | PostgreSQL-compatible local development and testing | IndexedDB FS first; OPFS AHP experimental | PostgreSQL dialect and catalog behavior, not SQLite compatibility. |
| lite4mariadb | MariaDB 13.1 / MySQL-compatible local development and testing | IndexedDB IDBFS | Real MariaDB/InnoDB, not a MySQL server connection; GPL-2.0-only. |
| DuckDB-Wasm | Analytical queries and files | OPFS | Columnar/Arrow results and Parquet/CSV workflows; not the default OLTP engine. |

## Acceptance tests before adding an engine to the UI

- Create, reopen and delete multiple databases of the same engine without cross-contamination.
- Verify persistence after reload and browser restart.
- Verify engine-specific data types, nulls, binary values and large integers.
- Verify multiple statements, transaction errors and rollback semantics.
- Verify cancellation where the adapter advertises it; PGlite and lite4mariadb currently advertise no cancellation and keep Stop disabled.
- Verify export/import using the engine's real native format, not a renamed file.
- Verify browser support, offline behavior after initial asset load, startup time, memory and large-file behavior.
- MariaDB: verify COOP/COEP isolation, pthread startup, IndexedDB persistence/deletion, worker lifecycle, and MariaDB-specific SQL semantics on Android Chrome. Treat the ~17 MB WASM module and GPL-2.0-only license as explicit trade-offs.
- Verify CSP, worker asset paths and hosting headers on the actual static deployment.


## Prototype boundary

The isolated PGlite prototype under `experiments/pglite/` remains for independent package and IndexedDB VFS regression checks. The main app now supports engine selection, query execution, schema/table browsing, tabular import, native tar.gz backup/restore and exclusive per-database Web Locks ownership. SQL cancellation remains intentionally unavailable.
