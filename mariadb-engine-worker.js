// Same-origin worker entry for lite4mariadb's pthread runtime.
import { Lite4MariaDB } from 'https://cdn.jsdelivr.net/npm/lite4mariadb@0.1.2/dist/index.mjs';

const WASM_URL = 'https://cdn.jsdelivr.net/npm/lite4mariadb@0.1.2/dist/lite4mariadb.wasm';
const PTHREAD_WORKER_URL = new URL('./mariadb-engine-runtime.js', self.location.href).href;

let database = null;

const handlers = {
  async create([options]) {
    if (database) throw new Error('lite4mariadb worker: already open');
    database = await Lite4MariaDB.create({
      ...(options || {}),
      locateFile(path, prefix) {
        if (path.endsWith('lite4mariadb.js')) return PTHREAD_WORKER_URL;
        if (path.endsWith('lite4mariadb.wasm')) return WASM_URL;
        return new URL(path, prefix || self.location.href).href;
      }
    });
    return true;
  },
  query([sql, params]) {
    return database.query(sql, params);
  },
  exec([sql, params]) {
    return database.exec(sql, params);
  },
  execMulti([sql]) {
    return database.execMulti(sql);
  },
  persist() {
    return database.persist();
  },
  dumpDataDir([options]) {
    return database.dumpDataDir(options);
  },
  async close() {
    await database.close();
    database = null;
    return true;
  }
};

self.onmessage = async event => {
  const { id, op, args } = event.data;
  try {
    if (!handlers[op]) throw new Error('lite4mariadb worker: unknown op ' + op);
    const result = await handlers[op](args || []);
    self.postMessage({ id, ok: true, result });
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      error: {
        message: error?.message || String(error),
        errno: error?.errno,
        sqlstate: error?.sqlstate
      }
    });
  }
};
