let SQL;
let engine;

function engineDependencyError(label, cause) {
  const error = new Error(label + ' の読み込みに失敗しました: ' + (cause?.message || cause));
  error.name = 'EngineDependencyLoadError';
  error.code = 'ENGINE_MODULE_LOAD_FAILED';
  error.cause = cause;
  return error;
}

async function importEngineModule(url, label) {
  try {
    return await import(url);
  } catch (error) {
    throw engineDependencyError(label, error);
  }
}

function deleteIndexedDb(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve(true);
    request.onerror = () => reject(request.error || new Error('IndexedDBデータを削除できませんでした。'));
    request.onblocked = () => reject(new Error('別のタブがデータベースを使用中のため削除できません。'));
  });
}

async function readySqlite() {
  if (!SQL) {
    const { default: initSqlJs } = await importEngineModule(
      'https://cdn.jsdelivr.net/npm/sql.js@1.13.0/+esm',
      'sql.js'
    );
    try {
      SQL = await initSqlJs({
        locateFile: file => 'https://cdn.jsdelivr.net/npm/sql.js@1.13.0/dist/' + file
      });
    } catch (error) {
      throw engineDependencyError('sql.js WASM runtime', error);
    }
  }
}

function quoteIdentifier(value) {
  return '"' + String(value).replaceAll('"', '""') + '"';
}

function normalizeSqliteResults(items) {
  return items.map(item => ({
    columns: item.columns.map(name => ({ name })),
    rows: item.values.map(row => row.map(value =>
      value instanceof Uint8Array ? new Uint8Array(value) : value
    ))
  }));
}

function normalizePgValue(value) {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value && typeof value === 'object') return JSON.stringify(value);
  return value;
}

function normalizePgResult(result) {
  const fields = result.fields || [];
  return {
    columns: fields.map(field => ({ name: field.name, type: String(field.dataTypeID) })),
    rows: (result.rows || []).map(row => fields.map(field => normalizePgValue(row[field.name]))),
    affectedRows: result.affectedRows,
    rowCount: result.rowCount,
    command: result.command
  };
}

function createSqliteAdapter(database) {
  const quote = quoteIdentifier;
  return {
    id: 'sqlite',
    capabilities: { supportsCancel: true, supportsNativeExport: true, supportsCsvImport: true },
    close() { database.close(); },
    execute(sql) { return normalizeSqliteResults(database.exec(sql)); },
    listTables() {
      const result = database.exec(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
      );
      return result[0]?.values.map(row => row[0]) || [];
    },
    readTable(name) {
      const table = quote(name);
      return {
        result: normalizeSqliteResults(database.exec('SELECT * FROM ' + table + ' LIMIT 200'))[0] || null,
        count: database.exec('SELECT COUNT(*) FROM ' + table)[0]?.values[0]?.[0] ?? 0
      };
    },
    export() { return database.export(); },
    importRows(payload) {
      const table = quote(payload.tableName);
      database.run('CREATE TABLE ' + table + ' (' +
        payload.columns.map((column, index) => quote(column) + ' ' + payload.types[index]).join(', ') + ')');
      const statement = database.prepare(
        'INSERT INTO ' + table + ' VALUES (' + payload.columns.map(() => '?').join(', ') + ')'
      );
      try {
        database.run('BEGIN');
        for (const row of payload.rows) {
          statement.run(row.map(value => value === '' ? null : typeof value === 'boolean' ? Number(value) : value));
        }
        database.run('COMMIT');
      } catch (error) {
        try { database.run('ROLLBACK'); } catch {}
        database.run('DROP TABLE IF EXISTS ' + table);
        throw error;
      } finally {
        statement.free();
      }
      return true;
    }
  };
}

async function createPostgresAdapter(databaseId, loadDataDir) {
  const { PGlite } = await importEngineModule(
    'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.3/dist/index.js',
    'PGlite'
  );
  const key = String(databaseId).replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!navigator.locks) throw new Error('PostgreSQLの複数タブ競合を防ぐWeb Locks APIが利用できません。');
  let releaseLock;
  let resolveAcquired;
  const releasePromise = new Promise(resolve => { releaseLock = resolve; });
  const acquiredPromise = new Promise(resolve => { resolveAcquired = resolve; });
  const lockRequest = navigator.locks.request('low-latte:pglite:' + key, { ifAvailable: true }, async lock => {
    resolveAcquired(Boolean(lock));
    if (lock) await releasePromise;
  }).catch(error => {
    resolveAcquired(false);
    throw error;
  });
  if (!await acquiredPromise) {
    await lockRequest;
    const error = new Error('このPostgreSQLデータベースは別のタブで使用中です。使用中のタブを閉じてから再試行してください。');
    error.code = 'PGLITE_LOCKED';
    throw error;
  }
  let database;
  try {
    database = await PGlite.create('idb://low-latte-pglite-' + key, loadDataDir ? { loadDataDir } : {});
  } catch (error) {
    releaseLock();
    await lockRequest;
    throw error;
  }
  return {
    id: 'postgresql',
    storageKey: key,
    capabilities: { supportsCancel: false, supportsNativeExport: true, supportsCsvImport: true },
    async close() { try { await database.close(); } finally { releaseLock(); await lockRequest; } },
    async deleteStorage() {
      try {
        await database.close();
        return await deleteIndexedDb('/pglite/low-latte-pglite-' + key);
      } finally {
        releaseLock();
        await lockRequest;
      }
    },
    async execute(sql) {
      const results = await database.exec(sql);
      return results.map(normalizePgResult);
    },
    async listTables() {
      const result = await database.query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name"
      );
      return result.rows.map(row => row.table_name);
    },
    async readTable(name) {
      const table = 'public.' + quoteIdentifier(name);
      const [rows, count] = await Promise.all([
        database.query('SELECT * FROM ' + table + ' LIMIT 200'),
        database.query('SELECT COUNT(*)::text AS count FROM ' + table)
      ]);
      return { result: normalizePgResult(rows), count: count.rows[0].count };
    },
    async export() {
      const dump = await database.dumpDataDir('gzip');
      return new Uint8Array(await dump.arrayBuffer());
    },
    async importRows(payload) {
      const allowedTypes = new Set(['INTEGER', 'REAL', 'TEXT', 'BOOLEAN']);
      const types = payload.types.map(type => {
        if (type === 'REAL') return 'DOUBLE PRECISION';
        return allowedTypes.has(type) ? type : 'TEXT';
      });
      const table = 'public.' + quoteIdentifier(payload.tableName);
      await database.exec('BEGIN');
      try {
        await database.exec('CREATE TABLE ' + table + ' (' +
          payload.columns.map((column, index) => quoteIdentifier(column) + ' ' + types[index]).join(', ') + ')');
        const placeholders = payload.columns.map((_, index) => '$' + (index + 1)).join(', ');
        const statement = 'INSERT INTO ' + table + ' VALUES (' + placeholders + ')';
        for (const row of payload.rows) {
          await database.query(statement, row.map(value => value === '' ? null : value));
        }
        await database.exec('COMMIT');
      } catch (error) {
        try { await database.exec('ROLLBACK'); } catch {}
        throw error;
      }
      return true;
    }
  };
}

function normalizeMariaResult(result) {
  const names = result.fields || Object.keys(result.rows?.[0] || {});
  const columns = names.map(name => ({ name }));
  return {
    columns,
    rows: (result.rows || []).map(row => columns.map(column => {
      const value = row[column.name];
      return value && typeof value === 'object' && !(value instanceof Uint8Array) ? JSON.stringify(value) : value;
    })),
    affectedRows: result.affected,
    rowCount: result.rows?.length ?? 0
  };
}

async function deleteMariaDbStorage(key) {
  if (!navigator.locks) throw new Error('MariaDBの複数タブ競合を防ぐWeb Locks APIが利用できません。');
  let acquired = false;
  await navigator.locks.request('low-latte:mariadb:' + key, { ifAvailable: true }, async lock => {
    if (!lock) return;
    acquired = true;
    await deleteIndexedDb('EM_FS_/mariadb/idb/low-latte-mariadb-' + key);
  });
  if (!acquired) { const error = new Error('このMariaDBデータベースは別のタブで使用中です。使用中のタブを閉じてから再試行してください。'); error.code = 'MARIADB_LOCKED'; throw error; }
}

async function createMariaDBAdapter(databaseId, loadDataDir) {
  const { Lite4MariaDBWorker } = await importEngineModule(
    'https://cdn.jsdelivr.net/npm/lite4mariadb@0.1.2/dist/worker.mjs',
    'lite4mariadb'
  );
  const key = String(databaseId).replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!navigator.locks) throw new Error('MariaDBの複数タブ競合を防ぐWeb Locks APIが利用できません。');
  let releaseLock, resolveAcquired;
  const releasePromise = new Promise(resolve => { releaseLock = resolve; });
  const acquiredPromise = new Promise(resolve => { resolveAcquired = resolve; });
  const lockRequest = navigator.locks.request('low-latte:mariadb:' + key, { ifAvailable: true }, async lock => { resolveAcquired(Boolean(lock)); if (lock) await releasePromise; }).catch(error => { resolveAcquired(false); throw error; });
  if (!await acquiredPromise) { await lockRequest; const error = new Error('このMariaDBデータベースは別のタブで使用中です。使用中のタブを閉じてから再試行してください。'); error.code = 'MARIADB_LOCKED'; throw error; }
  let database, databaseWorker;
  try {
    const databaseWorkerUrl = new URL('./mariadb-engine-worker.js', self.location.href);
    databaseWorkerUrl.search = new URL(self.location.href).search;
    databaseWorker = new Worker(databaseWorkerUrl, { type: 'module' });
    database = await Lite4MariaDBWorker.create({ dataDir: 'idb://low-latte-mariadb-' + key, ...(loadDataDir ? { loadDataDir } : {}) }, databaseWorker);
    if (loadDataDir) await database.persist();
  } catch (error) { try { await databaseWorker?.terminate(); } catch {} releaseLock(); await lockRequest; throw error; }
  const quote = value => String.fromCharCode(96) + String(value).replaceAll(String.fromCharCode(96), String.fromCharCode(96, 96)) + String.fromCharCode(96);
  return {
    id: 'mariadb', storageKey: key,
    capabilities: { supportsCancel: false, supportsNativeExport: true, supportsCsvImport: true },
    async close() { try { await database.close(); } finally { releaseLock(); await lockRequest; } },
    async deleteStorage() { try { await database.close(); return await deleteIndexedDb('EM_FS_/mariadb/idb/low-latte-mariadb-' + key); } finally { releaseLock(); await lockRequest; } },
    async persist() { await database.persist(); return true; },
    async execute(sql) { return (await database.execMulti(sql)).map(normalizeMariaResult); },
    async listTables() { const rows = await database.query('SHOW TABLES'); return rows.map(row => Object.values(row)[0]); },
    async readTable(name) { const table = quote(name); const [rows, count] = await Promise.all([database.exec('SELECT * FROM ' + table + ' LIMIT 200'), database.query('SELECT COUNT(*) AS count FROM ' + table)]); return { result: normalizeMariaResult(rows), count: count[0]?.count ?? 0 }; },
    async export() { return await database.dumpDataDir(); },
    async importRows(payload) {
      const allowed = new Set(['INTEGER', 'REAL', 'TEXT', 'BOOLEAN']);
      const types = payload.types.map(type => type === 'INTEGER' ? 'BIGINT' : type === 'REAL' ? 'DOUBLE' : allowed.has(type) ? type : 'TEXT');
      const table = quote(payload.tableName);
      const statement = 'INSERT INTO ' + table + ' VALUES (' + payload.columns.map(() => '?').join(', ') + ')';
      await database.exec('CREATE TABLE ' + table + ' (' + payload.columns.map((column, index) => quote(column) + ' ' + types[index]).join(', ') + ') ENGINE=InnoDB');
      try {
        await database.exec('START TRANSACTION');
        for (const row of payload.rows) await database.exec(statement, row.map(value => value === '' ? null : value));
        await database.exec('COMMIT');
      } catch (error) {
        try { await database.exec('ROLLBACK'); } catch {}
        try { await database.exec('DROP TABLE IF EXISTS ' + table); } catch {}
        throw error;
      }
      return true;
    }
  };
}

self.onmessage = async ({ data }) => {
  const { id, type, payload = {} } = data;
  try {
    let result;
    if (type === 'create' || type === 'open') {
      const engineId = payload.engineId || 'sqlite';
      let next;
      if (engineId === 'sqlite') {
        await readySqlite();
        if (type === 'create') {
          next = createSqliteAdapter(new SQL.Database());
        } else {
          const bytes = new Uint8Array(payload.bytes);
          const signature = 'SQLite format 3\0';
          if (bytes.length > 0 &&
              (bytes.length < 100 || new TextDecoder().decode(bytes.subarray(0, 16)) !== signature)) {
            throw new Error('SQLite形式のファイルではありません。');
          }
          const database = bytes.length === 0 ? new SQL.Database() : new SQL.Database(bytes);
          next = createSqliteAdapter(database);
        }
      } else if (engineId === 'postgresql') {
        next = await createPostgresAdapter(payload.databaseId, payload.loadDataDir);
      } else if (engineId === 'mariadb') {
        next = await createMariaDBAdapter(payload.databaseId, payload.loadDataDir);
      } else {
        throw new Error('未対応のデータベースエンジンです: ' + engineId);
      }
      const previous = engine;
      engine = next;
      if (previous) await previous.close();
      result = true;
    } else if (type === 'deleteStorage') {
      const key = String(payload.databaseId).replace(/[^a-zA-Z0-9_-]/g, '_');
      if (engine?.id === 'postgresql' && engine.storageKey === key) {
        result = await engine.deleteStorage();
        engine = null;
      } else if (engine?.id === 'mariadb' && engine.storageKey === key) {
        result = await engine.deleteStorage();
        engine = null;
      } else if (payload.engineId === 'mariadb') {
        result = await deleteMariaDbStorage(key);
      } else {
        result = await deleteIndexedDb('/pglite/low-latte-pglite-' + key);
      }
    } else {
      if (!engine) throw new Error('Database is not open');
      if (type === 'capabilities') result = engine.capabilities;
      else if (type === 'exec') result = await engine.execute(payload.sql);
      else if (type === 'schema') result = await engine.listTables();
      else if (type === 'table') result = await engine.readTable(payload.name);
      else if (type === 'export') result = await engine.export();
      else if (type === 'persist') result = engine.persist ? await engine.persist() : true;
      else if (type === 'importRows') result = await engine.importRows(payload);
      else if (type === 'close') { await engine.close(); engine = null; result = true; }
      else throw new Error('Unsupported worker request: ' + type);
    }

    const messageResult = result instanceof Uint8Array ? new Uint8Array(result) : result;
    self.postMessage(
      { id, result: messageResult },
      messageResult instanceof Uint8Array ? [messageResult.buffer] : []
    );
  } catch (error) {
    self.postMessage({
      id,
      error: { message: error.message, name: error.name, code: error.code, position: error.position, errno: error.errno, sqlstate: error.sqlstate }
    });
  }
};
