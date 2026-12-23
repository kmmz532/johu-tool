import { PGlite } from 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.3/dist/index.js';

let database;

function quoteIdentifier(value) {
  return '"' + String(value).replaceAll('"', '""') + '"';
}
function normalizeValue(value) {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return new Uint8Array(value);
  return value;
}
function normalizeResult(result) {
  const fields = result.fields || [];
  return {
    columns: fields.map(field => ({ name: field.name, type: String(field.dataTypeID) })),
    rows: (result.rows || []).map(row => fields.map(field => normalizeValue(row[field.name]))),
    affectedRows: result.affectedRows,
    rowCount: result.rowCount,
    command: result.command
  };
}

self.onmessage = async ({ data }) => {
  const { id, type, payload = {} } = data;
  try {
    let result;
    if (type === 'open') {
      if (database) await database.close();
      const key = String(payload.databaseId).replace(/[^a-zA-Z0-9_-]/g, '_');
      database = await PGlite.create('idb://low-latte-pglite-experiment-' + key);
      result = true;
    } else {
      if (!database) throw new Error('Database is not open');
      if (type === 'exec') {
        result = (await database.exec(payload.sql)).map(normalizeResult);
      } else if (type === 'schema') {
        const response = await database.query(
          "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name"
        );
        result = response.rows.map(row => row.table_name);
      } else if (type === 'table') {
        const table = quoteIdentifier(payload.name);
        const [rows, count] = await Promise.all([
          database.query('SELECT * FROM ' + table + ' LIMIT 200'),
          database.query('SELECT COUNT(*)::bigint AS count FROM ' + table)
        ]);
        result = {
          result: normalizeResult(rows),
          count: String(count.rows[0].count)
        };
      } else if (type === 'export') {
        const dump = await database.dumpDataDir('gzip');
        result = await dump.arrayBuffer();
      } else if (type === 'close') {
        await database.close();
        database = null;
        result = true;
      } else {
        throw new Error('Unsupported request: ' + type);
      }
    }
    self.postMessage({ id, result }, result instanceof ArrayBuffer ? [result] : []);
  } catch (error) {
    self.postMessage({
      id,
      error: {
        message: error.message,
        name: error.name,
        code: error.code,
        position: error.position
      }
    });
  }
};
