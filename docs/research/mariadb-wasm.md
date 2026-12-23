# MariaDB WASM integration

## Runtime

- Engine: MariaDB Server 13.1 with InnoDB, compiled to WebAssembly.
- Adapter: `lite4mariadb@0.1.2`, pinned to jsDelivr.
- Worker layout: Database Studio Worker RPC -> same-origin MariaDB worker entry -> upstream lite4mariadb module. The Emscripten pthread worker script is exposed at a same-origin virtual URL by the Service Worker, which serves the pinned upstream asset from the runtime cache. The WASM binary remains a CORS-enabled CDN fetch.
- Persistence: `idb://low-latte-mariadb-<database-id>` via Emscripten IDBFS.
- Locking: one Web Lock per MariaDB database ID.
- Backup: `.mariadb.tar.gz`, produced by `dumpDataDir()`; restore uses `loadDataDir`. This format is specific to lite4mariadb and is not interchangeable with PGlite or a normal MariaDB server dump.
- Cancellation: disabled. Terminating a worker while an InnoDB write is running is not treated as safe cancellation.

## Cross-origin isolation

The upstream pthread build requires `SharedArrayBuffer` and cross-origin isolation. GitHub Pages does not provide configurable response headers. The app Service Worker therefore adds:

- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Embedder-Policy: credentialless`

to controlled navigation responses. On the first visit, wait for the Service Worker to become active and reload the page once; subsequent navigations receive the isolation headers automatically. MariaDB is disabled when `crossOriginIsolated` is false; SQLite and PostgreSQL remain available. The COEP mode and all third-party resources must be retested when CDN assets change.

## Known trade-offs

- The upstream WASM module is approximately 17 MB and is fetched on first MariaDB use. The smaller pthread glue script is cached by the Service Worker and exposed through a same-origin worker URL; the browser CSP disallows cross-origin Worker construction.
- The engine is single-instance per worker; Database Studio enforces per-database exclusive ownership with Web Locks.
- MariaDB is highly compatible with MySQL but is not identical to every MySQL release or feature.
- The upstream package is GPL-2.0-only. Review distribution and application licensing obligations before treating this integration as a production distribution.
- The upstream project is early-stage. Verify Android Chrome startup, memory, IndexedDB persistence, export/restore, and browser compatibility before relying on it for important data.

## Upstream

- https://github.com/shyim/lite4mariadb
- https://lite4mariadb.shyim.de/
- https://www.npmjs.com/package/lite4mariadb
