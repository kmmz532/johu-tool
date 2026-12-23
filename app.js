const $ = id => document.getElementById(id);
const APP_MODULE_URL = new URL(import.meta.url);
const DATABASE_WORKER_URL = new URL('./database-worker.js', APP_MODULE_URL);
DATABASE_WORKER_URL.search = APP_MODULE_URL.search;
const DB_NAME = 'database-studio';
const STORE = 'databases';
const SAMPLE_SQL_MARIADB = [
  'CREATE TABLE IF NOT EXISTS users (',
  '  id INT PRIMARY KEY,',
  '  name VARCHAR(255) NOT NULL,',
  '  email VARCHAR(255) UNIQUE,',
  '  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
  ') ENGINE=InnoDB;',
  '',
  'INSERT INTO users (id, name, email) VALUES',
  "  (1, 'Alice', 'alice@example.com'),",
  "  (2, 'Bob', 'bob@example.com') ON DUPLICATE KEY UPDATE email=VALUES(email);",
  '',
  'SELECT * FROM users;'
].join('\n');

const SAMPLE_SQL = [
  'CREATE TABLE IF NOT EXISTS users (',
  '  id INTEGER PRIMARY KEY,',
  '  name TEXT NOT NULL,',
  '  email TEXT UNIQUE,',
  '  created_at TEXT DEFAULT CURRENT_TIMESTAMP',
  ');',
  '',
  'INSERT INTO users (id, name, email) VALUES',
  "  (1, 'Alice', 'alice@example.com'),",
  "  (2, 'Bob', 'bob@example.com') ON CONFLICT (email) DO NOTHING;",
  '',
  'SELECT * FROM users;'
].join('\n');

let worker;
let workerError = null;
let workerRequestId = 0;
const workerRequests = new Map();
let databases = [];
let activeId = null;
let dbReady = false;
let activeCapabilities = { supportsCancel: true, supportsNativeExport: true, supportsCsvImport: true };
let selectedTable = null;
let tableViewRequestId = 0;
let busy = false;
let cancelRequested = false;
let querySnapshot = null;
let lastResults = [];
let queryHistory = [];
const HISTORY_LIMIT = 30;

function createWorkerInfrastructureError(code, message, details = {}) {
  const error = new Error(message);
  error.name = 'WorkerInfrastructureError';
  error.code = code;
  error.workerUrl = DATABASE_WORKER_URL.href;
  Object.assign(error, details);
  return error;
}

function failWorker(error) {
  workerError = error;
  for (const pending of workerRequests.values()) pending.reject(error);
  workerRequests.clear();
}

function startWorker() {
  workerError = null;
  let receivedResponse = false;
  try {
    worker = new Worker(DATABASE_WORKER_URL, { type: 'module' });
  } catch (error) {
    const failure = createWorkerInfrastructureError(
      'WORKER_CREATE_FAILED',
      'Database Workerを作成できませんでした: ' + (error?.message || error)
    );
    workerError = failure;
    throw failure;
  }
  worker.addEventListener('message', event => {
    receivedResponse = true;
    const { id, result, error } = event.data;
    const pending = workerRequests.get(id);
    if (!pending) return;
    workerRequests.delete(id);
    if (error) {
      const failure = new Error(error.message);
      failure.name = error.name || 'Error';
      failure.code = error.code;
      failure.position = error.position;
      failure.errno = error.errno;
      failure.sqlstate = error.sqlstate;
      pending.reject(failure);
    } else pending.resolve(result);
  });
  worker.addEventListener('error', event => {
    event.preventDefault();
    const source = event.filename || DATABASE_WORKER_URL.href;
    const position = event.lineno ? ':' + event.lineno + ':' + (event.colno || 0) : '';
    const detail = event.message && event.message !== 'Script error.'
      ? event.message
      : 'スクリプトの取得または実行に失敗しました。';
    const failure = createWorkerInfrastructureError(
      receivedResponse ? 'WORKER_RUNTIME_ERROR' : 'WORKER_LOAD_FAILED',
      'Database Worker ' + (receivedResponse ? 'runtime error' : 'failed to load') +
        ': ' + detail + '\nSource: ' + source + position,
      { filename: source, lineNumber: event.lineno || null, columnNumber: event.colno || null }
    );
    failWorker(failure);
  });
  worker.addEventListener('messageerror', () => {
    failWorker(createWorkerInfrastructureError(
      'WORKER_MESSAGE_ERROR',
      'Database Worker message could not be decoded. URL: ' + DATABASE_WORKER_URL.href
    ));
  });
}
function callWorker(type, payload = {}) {
  return new Promise((resolve, reject) => {
    if (workerError) { reject(workerError); return; }
    if (!worker) {
      reject(createWorkerInfrastructureError(
        'WORKER_NOT_STARTED',
        'Database Workerが起動していません。URL: ' + DATABASE_WORKER_URL.href
      ));
      return;
    }
    const id = ++workerRequestId;
    workerRequests.set(id, { resolve, reject });
    try {
      worker.postMessage({ id, type, payload });
    } catch (error) {
      failWorker(createWorkerInfrastructureError(
        'WORKER_POST_MESSAGE_FAILED',
        'Database Workerへのメッセージ送信に失敗しました: ' + (error?.message || error)
      ));
    }
  });
}

function isWorkerInfrastructureError(error) {
  return typeof error?.code === 'string' &&
    (error.code.startsWith('WORKER_') || error.code.startsWith('ENGINE_'));
}

function isLegacyWorkerInvalidReason(reason) {
  return reason === 'Database Worker failed to load' ||
    reason === 'Database Worker message could not be decoded';
}

function openStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storeRequest(mode, action) {
  const handle = await openStore();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = handle.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      let result;
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    handle.close();
  }
}

const getAll = () => storeRequest('readonly', store => store.getAll());
const putRecord = record => storeRequest('readwrite', store => store.put(record));
const removeRecord = id => storeRequest('readwrite', store => store.delete(id));
const quoteId = name => '"' + String(name).replaceAll('"', '""') + '"';

function validateSnapshot(bytes) {
  const view = bytes instanceof ArrayBuffer
    ? new Uint8Array(bytes)
    : ArrayBuffer.isView(bytes)
      ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : null;
  const signature = 'SQLite format 3\0';
  // SQLite serializes a pristine, never-written in-memory database as a valid
  // zero-byte snapshot. Non-empty snapshots must have a complete SQLite header.
  if (!view || (view.byteLength > 0 &&
      (view.byteLength < 100 || new TextDecoder().decode(view.subarray(0, 16)) !== signature))) {
    throw new Error('SQLiteスナップショットが不正です（' + (view?.byteLength ?? 'unknown') + ' bytes）。保存データは更新していません。');
  }
  return bytes;
}

async function persist() {
  if (!dbReady || !activeId) return;
  const record = databases.find(item => item.id === activeId);
  if (!record) return;

  if (record.engineId === 'sqlite') {
    record.bytes = validateSnapshot(await callWorker('export'));
  } else if (record.engineId === 'mariadb') {
    await callWorker('persist');
  }
  record.updatedAt = Date.now();
  await putRecord(record);

}

function historyKey() {
  return 'database-studio:history:' + activeId;
}

function loadHistory() {
  try {
    queryHistory = JSON.parse(localStorage.getItem(historyKey()) || '[]');
    if (!Array.isArray(queryHistory)) queryHistory = [];
  } catch {
    queryHistory = [];
  }
  renderHistory();
}

function saveHistory(sql, duration) {
  const entry = { sql, duration, at: Date.now() };
  queryHistory = [entry, ...queryHistory.filter(item => item.sql !== sql)].slice(0, HISTORY_LIMIT);
  try {
    localStorage.setItem(historyKey(), JSON.stringify(queryHistory));
  } catch (error) {
    console.warn('SQL履歴を保存できませんでした:', error);
  }
  renderHistory();
}

function renderHistory() {
  const select = $('query-history');
  if (!select) return;
  select.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = queryHistory.length ? '履歴を選択…' : '履歴はありません';
  select.append(placeholder);
  queryHistory.forEach((item, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    const date = new Date(item.at).toLocaleString('ja-JP');
    const summary = item.sql.replace(/\s+/g, ' ').slice(0, 64);
    option.textContent = date + ' — ' + summary;
    select.append(option);
  });
  $('restore-history').disabled = true;
}

function setStatus(message) {
  $('query-status').textContent = message;
}

function showError(message, status = 'エラー') {
  $('query-error').textContent = message;
  $('query-error').hidden = false;
  setStatus(status);
}

function renderDatabases() {
  const list = $('database-list');
  $('database-count').textContent = String(databases.length);
  list.replaceChildren();

  for (const item of databases) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    const name = document.createElement('span');

    button.type = 'button';
    button.className = 'database-item';
    button.setAttribute('aria-current', String(item.id === activeId));
    name.textContent = item.name;
    const engineLabel = document.createElement('small');
    engineLabel.className = 'database-engine';
    engineLabel.textContent = item.engineId === 'postgresql' ? 'PostgreSQL' : item.engineId === 'mariadb' ? 'MariaDB' : 'SQLite';
    const openProblem = item.openError || item.invalidReason;
    if (openProblem) {
      engineLabel.classList.add('database-engine-warning');
      engineLabel.textContent += ' · 要確認';
      button.title = openProblem;
    }

    button.append(name, engineLabel);
    button.addEventListener('click', async () => {
      try {
        await activate(item.id);
      } catch (error) {
        item.openError = error.message || String(error);
        showError(item.name + ' を開けませんでした。保存データはIndexedDBに残しています。\n' + item.openError);
        renderDatabases();
      }
    });
    li.append(button);
    list.append(li);
  }
}

function renderTableEmpty() {
  selectedTable = null;
  tableViewRequestId++;
  $('data-card').hidden = true;
  $('data-title').textContent = 'データ';
  $('data-meta').textContent = '';

  const target = $('table-data');
  target.replaceChildren();
  for (const button of $('table-list').querySelectorAll('button[data-table]')) {
    button.setAttribute('aria-pressed', 'false');
  }
}

function clearTableSelection() {
  renderTableEmpty();
}

function renderTableEmptyMessage(message) {
  const target = $('table-data');
  const paragraph = document.createElement('p');
  paragraph.className = 'muted';
  paragraph.textContent = message;
  target.replaceChildren(paragraph);
}

function appendTable(container, columns, rows) {
  const wrapper = document.createElement('div');
  const table = document.createElement('table');
  const head = document.createElement('thead');
  const headerRow = document.createElement('tr');

  wrapper.className = 'table-wrap';

  for (const column of columns) {
    const th = document.createElement('th');
    th.textContent = typeof column === 'string' ? column : column.name;
    headerRow.append(th);
  }

  head.append(headerRow);
  table.append(head);

  const body = document.createElement('tbody');
  for (const row of rows) {
    const tr = document.createElement('tr');

    for (const value of row) {
      const td = document.createElement('td');

      if (value === null) {
        td.textContent = 'NULL';
        td.className = 'null';
      } else if (value instanceof Uint8Array) {
        td.textContent = 'BLOB (' + value.byteLength + ' bytes)';
      } else {
        td.textContent = String(value);
      }

      tr.append(td);
    }

    body.append(tr);
  }

  table.append(body);
  wrapper.append(table);
  container.append(wrapper);
}

async function loadTable(name) {
  selectedTable = name;
  const requestId = ++tableViewRequestId;
  $('data-card').hidden = false;
  $('data-title').textContent = name;
  $('data-meta').textContent = '読み込み中…';
  $('table-data').replaceChildren();

  for (const button of $('table-list').querySelectorAll('button[data-table]')) {
    button.setAttribute('aria-pressed', String(button.dataset.table === name));
  }

  try {
    const { result, count } = await callWorker('table', { name });
    if (requestId !== tableViewRequestId || selectedTable !== name) return;
    const container = $('table-data');
    $('data-meta').textContent = Number(count).toLocaleString('ja-JP') + ' 行（最大200件）';
    container.replaceChildren();

    if (result) {
      appendTable(container, result.columns, result.rows);
    } else {
      renderTableEmptyMessage('レコードはありません。');
    }
  } catch (error) {
    if (requestId !== tableViewRequestId || selectedTable !== name) return;
    $('data-meta').textContent = '';
    renderTableEmptyMessage('テーブルを読み込めませんでした: ' + error.message);
  }
}

async function showTable(name) {
  if (selectedTable === name) {
    clearTableSelection();
    return;
  }
  await loadTable(name);
}

async function renderSchema() {
  if (!dbReady) return;

  const tables = await callWorker('schema');
  const list = $('table-list');
  const card = $('schema-card');
  list.replaceChildren();

  if (!tables.length) {
    card.hidden = true;
    if (selectedTable) renderTableEmpty();
    return;
  }

  card.hidden = false;
  for (const name of tables) {
    const button = document.createElement('button');
    const label = document.createElement('span');

    button.type = 'button';
    button.dataset.table = name;
    button.setAttribute('aria-pressed', String(name === selectedTable));
    label.textContent = name;

    button.append(label);
    button.addEventListener('click', () => showTable(name));
    list.append(button);
  }

  if (selectedTable && !tables.includes(selectedTable)) {
    selectedTable = null;
    renderTableEmpty();
  }
  if (selectedTable) loadTable(selectedTable);
}

function updateResultExports() {
  const enabled = lastResults.length > 0;
  $('export-csv').disabled = !enabled;
  $('export-json').disabled = !enabled;
}

function renderResults(results) {
  lastResults = results;
  const target = $('query-results');
  target.replaceChildren();

  $('result-card').hidden = results.length === 0;
  if (!results.length) {
    $('result-count').textContent = '';
    updateResultExports();
    return;
  }

  let total = 0;
  results.forEach((result, index) => {
    total += result.rows.length;

    const section = document.createElement('section');
    const label = document.createElement('div');
    section.className = 'result-set';
    label.className = 'result-set-label';
    label.textContent = '結果 ' + (index + 1);

    if (results.length > 1) section.append(label);
    appendTable(section, result.columns, result.rows);
    target.append(section);
  });

  $('result-count').textContent = total.toLocaleString('ja-JP') + ' 行';
  updateResultExports();
}

async function activate(id, alreadyOpen = false) {
  if (busy) return;
  const record = databases.find(item => item.id === id);
  if (!record) return;
  if (activeId === id && dbReady && !alreadyOpen) return;

  const engineId = record.engineId || 'sqlite';
  if (!['sqlite', 'postgresql', 'mariadb'].includes(engineId)) {
    throw new Error('未対応のデータベースエンジンです: ' + engineId);
  }
  if (engineId === 'mariadb' && !crossOriginIsolated) {
    const error = new Error('MariaDBにはSharedArrayBufferが必要です。Service Workerの制御後にページを再読み込みしてください。');
    error.code = 'MARIADB_ISOLATION_REQUIRED';
    throw error;
  }
  const needsMetadata = !record.engineId || !record.engineVersion || !record.storageKind ||
    !record.storageKey || record.recordVersion !== 3 || Boolean(record.invalidReason);
  const storageKey = record.storageKey || record.id;
  if (!alreadyOpen) {
    await callWorker('open', {
      engineId,
      databaseId: storageKey,
      bytes: record.bytes
    });
  }
  activeCapabilities = await callWorker('capabilities');

  // Commit the format migration only after the engine has opened successfully.
  record.engineId = engineId;
  record.engineVersion = engineId === 'sqlite' ? 'sql.js@1.13.0' : engineId === 'postgresql' ? 'PGlite@0.6.3' : 'lite4mariadb@0.1.2 (MariaDB 13.1)';
  record.storageKind = engineId === 'sqlite' ? 'indexeddb-snapshot' : engineId === 'postgresql' ? 'pglite-indexeddb' : 'mariadb-idbfs';
  record.storageKey = storageKey;
  record.recordVersion = 3;
  let metadataSaveError = null;
  if (needsMetadata) {
    delete record.invalidReason;
    try {
      await putRecord(record);
    } catch (error) {
      metadataSaveError = error;
    }
  }
  delete record.openError;
  activeId = id;
  dbReady = true;
  updateRunButton();
  selectedTable = null;

  lastResults = [];
  updateResultExports();
  $('result-card').hidden = true;
  loadHistory();
  $('query-results').replaceChildren();
  $('result-count').textContent = '';

  renderDatabases();
  renderSchema();
  renderTableEmpty();
  if (metadataSaveError) {
    record.openError = 'データベースは開けましたが、メタデータを保存できませんでした: ' + metadataSaveError.message;
    showError(record.openError);
    renderDatabases();
  }
}

async function createDatabase(name, engineId = 'sqlite') {
  if (busy) throw new Error('SQL実行中はデータベースを作成できません。');
  const cleanName = name.trim();
  if (!cleanName) throw new Error('データベース名を入力してください。');
  if (!['sqlite', 'postgresql', 'mariadb'].includes(engineId)) throw new Error('未対応のデータベースエンジンです。');
  if (engineId === 'mariadb' && !crossOriginIsolated) throw new Error('MariaDBにはSharedArrayBufferが必要です。ページを再読み込みしてください。');

  const id = crypto.randomUUID();
  if (engineId === 'sqlite') {
    await callWorker('create', { engineId, databaseId: id });
  } else {
    await callWorker('open', { engineId, databaseId: id });
  }
  const record = {
    id,
    name: cleanName,
    engineId,
    engineVersion: engineId === 'sqlite' ? 'sql.js@1.13.0' : engineId === 'postgresql' ? 'PGlite@0.6.3' : 'lite4mariadb@0.1.2 (MariaDB 13.1)',
    storageKind: engineId === 'sqlite' ? 'indexeddb-snapshot' : engineId === 'postgresql' ? 'pglite-indexeddb' : 'mariadb-idbfs',
    storageKey: id,
    recordVersion: 3,
    ...(engineId === 'sqlite' ? { bytes: validateSnapshot(await callWorker('export')) } : {}),
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  databases.push(record);
  await putRecord(record);
  await activate(record.id, engineId !== 'sqlite');
}

function updateRunButton() {
  const button = $('run-query');
  const label = $('run-query-label');
  const canCancel = Boolean(activeCapabilities.supportsCancel && querySnapshot);
  label.textContent = busy ? (canCancel ? '停止' : '実行中') : '実行';
  button.disabled = busy ? !canCancel : !dbReady;
  button.classList.toggle('is-running', busy && canCancel);
  button.setAttribute('aria-label', busy ? (canCancel ? 'SQLの実行を停止' : 'SQLを実行中') : 'SQLを実行');
  button.title = busy ? (canCancel ? '実行を停止して実行前の状態に戻す' : 'SQLを実行しています') : 'SQLを実行';
  const shortcut = button.querySelector('kbd');
  if (shortcut) shortcut.hidden = busy;
}

async function runQuery() {
  if (!dbReady || busy) return;

  const editor = $('sql-editor');
  const selectedSql = editor.value.slice(editor.selectionStart, editor.selectionEnd).trim();
  const sql = selectedSql || editor.value.trim();
  if (!sql) return;

  cancelRequested = false;
  busy = true;
  querySnapshot = null;
  updateRunButton();
  $('query-error').hidden = true;
  $('query-error').textContent = '';
  setStatus('準備中…');
  try {
    querySnapshot = activeCapabilities.supportsCancel ? await callWorker('export') : null;
  } catch (error) {
    busy = false;
    querySnapshot = null;
    updateRunButton();
    setStatus('準備エラー');
    $('query-error').textContent = error.message;
    $('query-error').hidden = false;
    return;
  }
  updateRunButton();
  setStatus('実行中…');

  const startedAt = performance.now();
  let results;

  try {
    results = await callWorker('exec', { sql });
  } catch (error) {
    if (cancelRequested) {
      // cancelQuery owns restoration and UI cleanup; do not clear its snapshot here.
      return;
    }
    $('query-error').textContent = error.message;
    $('query-error').hidden = false;

    try {
      await persist();
      renderSchema();
    } catch (saveError) {
      $('query-error').textContent += '\n保存エラー: ' + saveError.message;
    }

    setStatus('エラー');
    busy = false;
    querySnapshot = null;
    updateRunButton();
    return;
  }

  renderResults(results);
  saveHistory(sql, Math.round(performance.now() - startedAt));
  renderSchema();

  try {
    await persist();
    setStatus('完了 · ' + Math.round(performance.now() - startedAt) + ' ms');
  } catch (error) {
    $('query-error').textContent =
      'SQLは実行されましたが、ブラウザへの保存に失敗しました: ' + error.message;
    $('query-error').hidden = false;
    setStatus('保存エラー');
  } finally {
    busy = false;
    querySnapshot = null;
    updateRunButton();
  }
}

async function cancelQuery() {
  if (!busy || !querySnapshot) return;
  const snapshot = querySnapshot;
  cancelRequested = true;
  worker.terminate();
  for (const pending of workerRequests.values()) pending.reject(new Error('Query cancelled'));
  workerRequests.clear();

  try {
    startWorker();
    await callWorker('open', { bytes: snapshot });
    dbReady = true;
    setStatus('キャンセル済み');
  } catch (error) {
    dbReady = false;
    $('query-error').textContent = 'キャンセル後のDB復元に失敗しました: ' + error.message;
    $('query-error').hidden = false;
    setStatus('復元エラー');
  } finally {
    busy = false;
    querySnapshot = null;
    updateRunButton();
  }
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text;
  if (value instanceof Uint8Array) {
    text = 'base64:' + btoa(Array.from(value, byte => String.fromCharCode(byte)).join(''));
  } else {
    text = String(value);
  }
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

function exportResults(format) {
  if (!lastResults.length) return;
  const payload = lastResults.map(result => {
    const rows = result.rows.map(row => Object.fromEntries(
      result.columns.map((column, index) => [typeof column === 'string' ? column : column.name, row[index] instanceof Uint8Array
        ? { type: 'base64', data: btoa(Array.from(row[index], byte => String.fromCharCode(byte)).join('')) }
        : row[index]])
    ));
    if (format === 'json') return { columns: result.columns.map(column => typeof column === 'string' ? column : column.name), rows };
    return result.columns.map(column => csvCell(typeof column === 'string' ? column : column.name)).join(',') + '\r\n' +
      result.rows.map(row => row.map(csvCell).join(',')).join('\r\n');
  });
  const content = format === 'json'
    ? JSON.stringify(payload, null, 2)
    : payload.join('\r\n\r\n');
  const type = format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';
  const extension = format === 'json' ? 'json' : 'csv';
  downloadBlob(new Blob(['\uFEFF', content], { type }), 'query-results.' + extension);
}

function parseCsv(source) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.length === 0) quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (quoted) throw new Error('CSVの引用符が閉じられていません。');
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(values => values.some(value => value !== ''));
}

function inferSqlType(values) {
  const present = values.filter(value => value !== null && value !== undefined && value !== '');
  if (!present.length) return 'TEXT';
  if (present.every(value => typeof value === 'boolean')) return 'BOOLEAN';
  if (present.every(value => typeof value === 'number' && Number.isInteger(value))) return 'INTEGER';
  if (present.every(value => typeof value === 'number' && Number.isFinite(value))) return 'REAL';
  return 'TEXT';
}

async function importTabularFile(file) {
  if (busy) throw new Error('SQL実行中はデータを取り込めません。');
  if (file.size > 25 * 1024 * 1024) throw new Error('ファイルサイズは25MBまでです。');
  const source = await file.text();
  let columns;
  let rows;
  if (file.name.toLowerCase().endsWith('.json')) {
    const parsed = JSON.parse(source);
    if (!Array.isArray(parsed) || !parsed.length || parsed.some(item => !item || typeof item !== 'object' || Array.isArray(item))) {
      throw new Error('JSONはオブジェクトの配列にしてください。');
    }
    columns = [...new Set(parsed.flatMap(item => Object.keys(item)))];
    rows = parsed.map(item => columns.map(column => {
      const value = item[column];
      return value && typeof value === 'object' ? JSON.stringify(value) : value ?? null;
    }));
  } else {
    const parsed = parseCsv(source.replace(/^\uFEFF/, ''));
    if (parsed.length < 2) throw new Error('CSVにはヘッダーと1行以上のデータが必要です。');
    columns = parsed[0].map((value, index) => value.trim() || 'column_' + (index + 1));
    const dataRows = parsed.slice(1);
    if (dataRows.some(row => row.length !== columns.length)) throw new Error('CSVの列数が一致しません。');
    rows = dataRows.map(row => columns.map((_, index) => row[index] ?? null));
  }
  if (!columns.length || columns.length > 200) throw new Error('列数は1〜200列にしてください。');
  if (rows.length > 100000) throw new Error('一度に取り込める行数は100,000行までです。');
  if (new Set(columns).size !== columns.length) throw new Error('列名が重複しています。');

  const tableName = file.name.replace(/\.[^.]+$/, '').normalize('NFKC').replace(/[^\p{L}\p{N}_]/gu, '_') || 'imported_data';
  await callWorker('importRows', { tableName, columns, types: columns.map((_, index) => inferSqlType(rows.map(row => row[index]))), rows });
  await persist();
  renderSchema();
  setStatus(rows.length.toLocaleString('ja-JP') + ' 行を取り込みました');
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function exportDatabase() {
  if (!dbReady || busy) return;

  const record = databases.find(item => item.id === activeId);
  const name = (record?.name || 'database').replace(/[\\/:*?"<>|]/g, '_');
  const bytes = await callWorker('export');
  if (record.engineId === 'postgresql') {
    downloadBlob(new Blob([bytes], { type: 'application/gzip' }), name + '.tar.gz');
  } else if (record.engineId === 'mariadb') {
    downloadBlob(new Blob([bytes], { type: 'application/gzip' }), name + '.mariadb.tar.gz');
  } else {
    downloadBlob(new Blob([bytes], { type: 'application/vnd.sqlite3' }), name + '.sqlite');
  }
}

async function importDatabase(file) {
  if (busy) throw new Error('SQL実行中はデータベースを開けません。');
  const id = crypto.randomUUID();
  const isMariaDump = /\.mariadb\.tar\.gz$/i.test(file.name);
  const isPostgresDump = !isMariaDump && /\.(?:tar\.gz|tgz)$/i.test(file.name);
  let record;
  if (isMariaDump) {
    if (!crossOriginIsolated) throw new Error('MariaDBのバックアップ復元にはCross-Origin Isolationが必要です。');
    await callWorker('open', { engineId: 'mariadb', databaseId: id, loadDataDir: file });
    record = {
      id,
      name: file.name.replace(/\.mariadb\.tar\.gz$/i, '') || 'Imported MariaDB database',
      engineId: 'mariadb',
      engineVersion: 'lite4mariadb@0.1.2 (MariaDB 13.1)',
      storageKind: 'mariadb-idbfs',
      storageKey: id,
      recordVersion: 3,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    databases.push(record);
    await putRecord(record);
    await activate(record.id, true);
    return;
  }
  if (isPostgresDump) {
    await callWorker('open', { engineId: 'postgresql', databaseId: id, loadDataDir: file });
    record = {
      id,
      name: file.name.replace(/\.(?:tar\.gz|tgz)$/i, '') || 'Imported PostgreSQL database',
      engineId: 'postgresql',
      engineVersion: 'PGlite@0.6.3',
      storageKind: 'pglite-indexeddb',
      storageKey: id,
      recordVersion: 2,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    databases.push(record);
    await putRecord(record);
    await activate(record.id, true);
    return;
  }
  const input = new Uint8Array(await file.arrayBuffer());
  await callWorker('open', { engineId: 'sqlite', bytes: input });
  const importedBytes = validateSnapshot(await callWorker('export'));
  record = {
    id,
    name: file.name.replace(/\.(sqlite3?|db)$/i, '') || 'Imported database',
    engineId: 'sqlite',
    engineVersion: 'sql.js@1.13.0',
    storageKind: 'indexeddb-snapshot',
    recordVersion: 2,
    storageKey: id,
    bytes: importedBytes,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  databases.push(record);
  await putRecord(record);
  await activate(record.id, true);
}
async function deleteDatabase() {
  if (busy) return;
  const record = databases.find(item => item.id === activeId);
  if (!record) return;

  if (!confirm('「' + record.name + '」を削除します。この操作は取り消せません。')) return;

  const id = activeId;
  dbReady = false;
  if (record.engineId === 'postgresql' || record.engineId === 'mariadb') {
    await callWorker('deleteStorage', { databaseId: record.storageKey || record.id, engineId: record.engineId });
  } else {
    await callWorker('create');
  }
  await removeRecord(id);
  try { localStorage.removeItem('database-studio:history:' + id); } catch {}
  databases = databases.filter(item => item.id !== id);

  if (databases.length) {
    await activate(databases[0].id);
  } else {
    await createDatabase('My database');
  }
}

function setupResponsiveMenu() {
  const menu = $('mobile-menu');
  const menuButton = $('mobile-menu-button');
  const closeButton = $('close-mobile-menu');
  const databaseContent = $('mobile-database-content');
  const fileActions = $('mobile-file-actions');
  const currentDbActions = $('mobile-db-actions');
  const topActions = $('import-button').parentElement;
  const dbActions = $('export-db').parentElement;
  const sidebar = $('database-list').closest('.sidebar');
  const sidebarPlaceholder = document.createComment('database-sidebar');
  sidebar.before(sidebarPlaceholder);
  const topPlaceholder = document.createComment('top-actions');
  const dbPlaceholder = document.createComment('db-actions');
  topActions.before(topPlaceholder);
  dbActions.before(dbPlaceholder);
  const media = window.matchMedia('(max-width: 900px)');

  const sync = () => {
    if (media.matches) {
      databaseContent.append(sidebar);
      fileActions.append(topActions);
      currentDbActions.append(dbActions);
    } else {
      topPlaceholder.after(topActions);
      dbPlaceholder.after(dbActions);
      sidebarPlaceholder.after(sidebar);
      if (menu.open) menu.close();
    }
  };
  media.addEventListener('change', sync);
  sync();

  const closeMenu = () => {
    if (!menu.open || menu.classList.contains('is-closing')) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      menu.close();
      return;
    }
    menu.classList.add('is-closing');
  };

  menuButton.addEventListener('click', () => {
    if (menu.open) {
      closeMenu();
      return;
    }
    menu.classList.remove('is-closing');
    menu.showModal();
    menuButton.setAttribute('aria-expanded', 'true');
  });
  closeButton.addEventListener('click', closeMenu);
  menu.addEventListener('cancel', event => {
    event.preventDefault();
    closeMenu();
  });
  menu.addEventListener('animationend', event => {
    if (event.target === menu && event.animationName === 'drawer-exit' && menu.open) {
      menu.close();
    }
  });
  menu.addEventListener('close', () => {
    menu.classList.remove('is-closing');
    menuButton.setAttribute('aria-expanded', 'false');
  });
  menu.addEventListener('click', event => {
    if (event.target === menu) closeMenu();
  });
  menu.querySelector('.mobile-menu-content').addEventListener('click', event => {
    if (event.target.closest('button')) closeMenu();
  });
}

function setupPaneLayout() {
  const app = $('app');
  const mainArea = document.querySelector('.main-area');
  const sidebar = $('database-list').closest('.sidebar');
  const actionArea = $('action-area');
  const sidebarSplitter = $('sidebar-splitter');
  const actionSplitter = $('action-splitter');
  const desktop = window.matchMedia('(min-width: 901px)');
  const wideDesktop = window.matchMedia('(min-width: 1120px)');
  const storageKey = 'database-studio:workbench-layout:v1';
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(storageKey) || '{}') || {};
  } catch {
    stored = {};
  }
  const state = {
    sidebarWidth: Number.isFinite(stored.sidebarWidth) ? stored.sidebarWidth : 248,
    actionWidth: Number.isFinite(stored.actionWidth) ? stored.actionWidth : null
  };

  const sidebarBounds = () => {
    const width = app.clientWidth || Math.max(320, window.innerWidth - 40);
    return { min: 180, max: Math.max(180, Math.min(420, width * .42)) };
  };
  const actionBounds = () => {
    const width = mainArea.clientWidth || Math.max(680, window.innerWidth - 360);
    return { min: 300, max: Math.max(300, Math.min(620, width - 372)) };
  };
  const currentActionWidth = () => {
    const measured = actionArea.getBoundingClientRect().width;
    if (measured > 0) return measured;
    return state.actionWidth ?? (mainArea.clientWidth || Math.max(680, window.innerWidth - 360)) * .42;
  };
  const save = () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Layout preferences are optional; the workspace remains usable without storage.
    }
  };
  const apply = () => {
    if (!desktop.matches) {
      app.classList.remove('is-sidebar-collapsed');
      mainArea.classList.remove('is-actions-collapsed');
      sidebar.inert = false;
      actionArea.inert = false;
      sidebarSplitter.setAttribute('aria-hidden', 'true');
      actionSplitter.setAttribute('aria-hidden', 'true');
      sidebarSplitter.tabIndex = -1;
      actionSplitter.tabIndex = -1;
      return;
    }

    const side = clamp(state.sidebarWidth, ...Object.values(sidebarBounds()));
    app.style.setProperty('--sidebar-track', side + 'px');
    app.classList.remove('is-sidebar-collapsed');
    sidebar.inert = false;
    sidebarSplitter.setAttribute('aria-hidden', String(!wideDesktop.matches));
    sidebarSplitter.tabIndex = wideDesktop.matches ? 0 : -1;
    sidebarSplitter.setAttribute('aria-valuemin', String(sidebarBounds().min));
    sidebarSplitter.setAttribute('aria-valuemax', String(Math.round(sidebarBounds().max)));
    sidebarSplitter.setAttribute('aria-valuenow', String(Math.round(side)));
    sidebarSplitter.setAttribute('aria-valuetext', Math.round(side) + 'ピクセル');

    const action = clamp(state.actionWidth ?? currentActionWidth(), ...Object.values(actionBounds()));
    if (state.actionWidth === null) mainArea.style.removeProperty('--action-track');
    else mainArea.style.setProperty('--action-track', action + 'px');
    mainArea.classList.remove('is-actions-collapsed');
    actionArea.inert = false;
    actionSplitter.setAttribute('aria-hidden', String(!wideDesktop.matches));
    actionSplitter.tabIndex = wideDesktop.matches ? 0 : -1;
    actionSplitter.setAttribute('aria-valuemin', String(actionBounds().min));
    actionSplitter.setAttribute('aria-valuemax', String(Math.round(actionBounds().max)));
    actionSplitter.setAttribute('aria-valuenow', String(Math.round(action)));
    actionSplitter.setAttribute('aria-valuetext', Math.round(action) + 'ピクセル');
  };

  const attachResize = (element, kind) => {
    let drag = null;
    const bounds = kind === 'sidebar' ? sidebarBounds : actionBounds;
    const readValue = kind === 'sidebar'
      ? () => clamp(state.sidebarWidth, ...Object.values(sidebarBounds()))
      : () => clamp(currentActionWidth(), ...Object.values(actionBounds()));
    const writeValue = value => {
      const next = clamp(value, ...Object.values(bounds()));
      if (kind === 'sidebar') state.sidebarWidth = next;
      else state.actionWidth = next;
      apply();
    };
    const enabled = () => wideDesktop.matches;

    element.addEventListener('pointerdown', event => {
      if (!enabled() || (event.pointerType === 'mouse' && event.button !== 0)) return;
      event.preventDefault();
      drag = { pointerId: event.pointerId, startX: event.clientX, startValue: readValue() };
      try { element.setPointerCapture(event.pointerId); } catch { /* Pointer capture is an enhancement. */ }
      document.body.classList.add('is-pane-resizing');
    });
    element.addEventListener('pointermove', event => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const delta = event.clientX - drag.startX;
      writeValue(kind === 'sidebar' ? drag.startValue + delta : drag.startValue - delta);
    });
    const finish = event => {
      if (!drag || (event && drag.pointerId !== event.pointerId)) return;
      drag = null;
      document.body.classList.remove('is-pane-resizing');
      save();
    };
    element.addEventListener('pointerup', finish);
    element.addEventListener('pointercancel', finish);
    element.addEventListener('lostpointercapture', finish);

    element.addEventListener('keydown', event => {
      const boundsNow = bounds();
      const current = readValue();
      let next;
      const step = event.shiftKey ? 48 : 16;
      if (event.key === 'Home') next = boundsNow.min;
      else if (event.key === 'End') next = boundsNow.max;
      else if (event.key === 'ArrowLeft') next = current + (kind === 'action' ? step : -step);
      else if (event.key === 'ArrowRight') next = current + (kind === 'action' ? -step : step);
      else return;
      event.preventDefault();
      writeValue(next);
      save();
    });
  };

  attachResize(sidebarSplitter, 'sidebar');
  attachResize(actionSplitter, 'action');
  desktop.addEventListener('change', apply);
  wideDesktop.addEventListener('change', apply);
  window.addEventListener('resize', apply);
  apply();
}

function bind() {
  setupResponsiveMenu();
  setupPaneLayout();
  const mariaOption = $('new-engine').querySelector('option[value="mariadb"]');
  if (!crossOriginIsolated) {
    mariaOption.disabled = true;
    mariaOption.textContent = 'MariaDB（再読み込み後に利用可能）';
    $('engine-note').hidden = false;
  }
  $('new-database').addEventListener('click', () => {
    $('new-name').value = 'My database';
    $('new-engine').value = 'sqlite';
    $('new-error').hidden = true;
    $('new-error').textContent = '';
    $('new-dialog').showModal();
    $('new-name').focus();
  });

  $('new-form').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await createDatabase($('new-name').value, $('new-engine').value);
      $('new-dialog').close();
    } catch (error) {
      $('new-error').textContent = error.message;
      $('new-error').hidden = false;
    }
  });
  $('new-form').querySelectorAll('[data-close]').forEach(button => {
    button.addEventListener('click', () => $('new-dialog').close());
  });

  $('run-query').addEventListener('click', () => busy ? cancelQuery() : runQuery());
  $('sql-editor').addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      runQuery();
    }
  });
  $('sample-query').addEventListener('click', () => {
    const record = databases.find(item => item.id === activeId);
    $('sql-editor').value = record?.engineId === 'mariadb' ? SAMPLE_SQL_MARIADB : SAMPLE_SQL;
    $('sql-editor').focus();
    document.querySelector('.editor-tools-menu').open = false;
  });
  $('refresh-schema').addEventListener('click', renderSchema);
  $('export-db').addEventListener('click', exportDatabase);
  $('export-csv').addEventListener('click', () => exportResults('csv'));
  $('export-json').addEventListener('click', () => exportResults('json'));
  $('query-history').addEventListener('change', event => {
    $('restore-history').disabled = event.target.value === '';
  });
  $('restore-history').addEventListener('click', () => {
    const item = queryHistory[Number($('query-history').value)];
    if (!item) return;
    $('sql-editor').value = item.sql;
    $('sql-editor').focus();
  });
  $('import-data-button').addEventListener('click', () => {
    document.querySelector('.editor-tools-menu').open = false;
    $('import-data-file').click();
  });
  $('import-data-file').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      await importTabularFile(file);
    } catch (error) {
      showError('CSV / JSONを取り込めませんでした: ' + error.message);
    } finally {
      event.target.value = '';
    }
  });
  $('delete-db').addEventListener('click', deleteDatabase);
  $('import-button').addEventListener('click', () => $('import-file').click());

  $('import-file').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      await importDatabase(file);
    } catch (error) {
      $('query-error').textContent = 'データベースを開けませんでした: ' + error.message;
      $('query-error').hidden = false;
      setStatus('エラー');
    } finally {
      event.target.value = '';
    }
  });
}

let installPrompt = null;
let waitingWorker = null;

function setupPwa() {
  if (!('serviceWorker' in navigator)) return;

  const installButton = $('pwa-install');
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    installButton.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    installButton.hidden = true;
  });
  installButton.addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    installButton.hidden = true;
  });

  const updateNotice = $('update-notice');
  const applyUpdate = $('apply-update');
  const showUpdate = worker => {
    waitingWorker = worker;
    updateNotice.hidden = false;
  };
  applyUpdate.addEventListener('click', () => {
    if (waitingWorker) waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  });

  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) location.reload();
    hadController = true;
  });

  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
    .then(registration => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        showUpdate(registration.waiting);
      }
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdate(installing);
          }
        });
      });
      registration.update().catch(() => {});
    })
    .catch(error => console.warn('Service Worker registration failed:', error));
}

async function start() {
  bind();
  setupPwa();
  startWorker();

  const storedDatabases = await getAll();
  databases = storedDatabases;
  activeId = null;
  dbReady = false;
  const openFailures = [];

  for (const record of storedDatabases) {
    const engineId = record.engineId || 'sqlite';

    try {
      await activate(record.id);
      break;
    } catch (error) {
      if (isWorkerInfrastructureError(error)) throw error;
      record.openError = error.message || 'データベースを開けませんでした';

      if (engineId === 'sqlite') {
        try {
          validateSnapshot(record.bytes);
          // Header-valid data may still fail for a transient reason. Keep it retryable.
          delete record.invalidReason;
        } catch (validationError) {
          record.invalidReason = validationError.message;
          try { await putRecord(record); }
          catch (saveError) { console.warn('SQLite検証状態を保存できませんでした:', saveError); }
        }
      } else {
        delete record.invalidReason;
      }

      openFailures.push({ name: record.name || '名称未設定', error: record.openError });
      console.warn('保存済みデータベースを開けませんでした:', record.name, error);
    }
  }

  if (storedDatabases.length === 0) {
    await createDatabase('My database');
  } else {
    // Do not silently replace inaccessible saved databases with a new blank database.
    // Keep the original entries visible so the user can retry or export/recover them.
    renderDatabases();
  }

  if (openFailures.length) {
    const details = openFailures.map(item => '・' + item.name + ': ' + item.error).join('\n');
    showError('保存済みデータベースを開けませんでした。元データはIndexedDBに残しています。\n' + details);
  }

  $('startup').hidden = true;
  $('app').hidden = false;
}

function errorText(error) {
  if (error instanceof Error) return error.stack || error.name + ': ' + error.message;
  if (typeof error === 'string') return error;
  try { return JSON.stringify(error, null, 2); } catch { return String(error); }
}

async function collectDiagnostics(error) {
  const lines = [
    'Database Studio 起動エラー',
    '日時: ' + new Date().toISOString(),
    'URL: ' + location.href,
    'エラー: ' + (error?.name || 'Error') + ': ' + (error?.message || String(error)),
    '',
    'スタックトレース:',
    errorText(error),
    '',
    '環境:',
    'User-Agent: ' + navigator.userAgent,
    'Online: ' + navigator.onLine,
    'Service Worker: ' + (navigator.serviceWorker?.controller?.scriptURL || 'controllerなし'),
    'Worker URL: ' + (error?.workerUrl || DATABASE_WORKER_URL.href),
    'Worker source: ' + (error?.filename || 'unknown'),
    'Worker position: ' + (error?.lineNumber || 'unknown') + ':' + (error?.columnNumber || 0)
  ];
  try {
    const records = await getAll();
    lines.push('', '保存データベース: ' + records.length + ' 件');
    for (const record of records) {
      const bytes = record.bytes;
      const view = bytes instanceof ArrayBuffer
        ? new Uint8Array(bytes)
        : ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : null;
      const header = view ? Array.from(view.slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join(' ') : '取得不可';
      lines.push('- ' + (record.name || '(no name)') +
        ' / id=' + record.id +
        ' / bytes=' + (view?.byteLength ?? 'unknown') +
        ' / type=' + (bytes?.constructor?.name || typeof bytes) +
        ' / header=' + header +
        ' / invalid=' + (record.invalidReason || 'no'));
    }
  } catch (diagnosticError) {
    lines.push('', 'IndexedDB診断エラー: ' + errorText(diagnosticError));
  }
  return lines.join('\\n');
}

async function clearAppCachesAndReload(button) {
  button.disabled = true;
  button.textContent = 'キャッシュを削除しています…';
  try {
    // Remove only this app's Cache Storage entries. IndexedDB (user databases)
    // and localStorage (query history) are deliberately left untouched.
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith('database-studio-'))
      .map(key => caches.delete(key)));

    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations
        .filter(registration => {
          const script = registration.active?.scriptURL ||
            registration.waiting?.scriptURL || registration.installing?.scriptURL || '';
          return script.startsWith(new URL('./sw.js', location.href).href);
        })
        .map(registration => registration.unregister()));
    }

    try { sessionStorage.removeItem('database-studio:isolation-reload'); } catch {}
    // A unique navigation URL also bypasses stale document-level HTTP caches.
    const url = new URL(location.href);
    url.searchParams.set('refresh', String(Date.now()));
    location.replace(url.href);
  } catch (error) {
    button.disabled = false;
    button.textContent = 'キャッシュを消して再読み込み';
    showRuntimeError(new Error('キャッシュの削除に失敗しました: ' + (error.message || error)));
  }
}

function showStartupError(error) {
  const target = $('startup');
  target.className = 'startup startup-error';
  target.replaceChildren();

  const heading = document.createElement('h1');
  heading.textContent = '起動できませんでした';
  const message = document.createElement('p');
  message.className = 'startup-message';
  message.textContent = error?.message || String(error);
  const details = document.createElement('pre');
  details.className = 'diagnostic-details';
  details.textContent = 'エラー情報を取得しています…';
  details.setAttribute('aria-label', 'エラー詳細');
  const actions = document.createElement('div');
  actions.className = 'diagnostic-actions';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'button filled';
  copy.textContent = 'エラー情報をコピー';
  const clearCache = document.createElement('button');
  clearCache.type = 'button';
  clearCache.className = 'button tonal';
  clearCache.textContent = 'キャッシュを消して再読み込み';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'button text-button';
  retry.textContent = '再試行';
  copy.addEventListener('click', async () => {
    const text = details.textContent;
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = 'コピーしました';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(details);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copy.textContent = '選択しました。コピーしてください';
    }
  });
  clearCache.addEventListener('click', () => clearAppCachesAndReload(clearCache));
  retry.addEventListener('click', () => location.reload());
  actions.append(copy, clearCache, retry);
  target.append(heading, message, details, actions);
  collectDiagnostics(error).then(value => { details.textContent = value; });
  console.error(error);
}

function showRuntimeError(error) {
  if ($('startup') && !$('startup').hidden) return;
  const target = $('query-error');
  if (!target) return;
  const heading = document.createElement('strong');
  heading.textContent = 'アプリでエラーが発生しました';
  const message = document.createElement('p');
  message.textContent = error?.message || String(error);
  const details = document.createElement('pre');
  details.className = 'diagnostic-details';
  details.textContent = errorText(error);
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'button tonal';
  copy.textContent = 'エラー情報をコピー';
  copy.addEventListener('click', async () => {
    const diagnostic = await collectDiagnostics(error);
    try {
      await navigator.clipboard.writeText(diagnostic);
      copy.textContent = 'コピーしました';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(details);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copy.textContent = '選択しました。コピーしてください';
    }
  });
  target.replaceChildren(heading, message, details, copy);
  target.hidden = false;
}

window.addEventListener('error', event => {
  const error = event.error || new Error(event.message || 'Uncaught error');
  console.error('Uncaught error:', error);
  showRuntimeError(error);
});
window.addEventListener('unhandledrejection', event => {
  console.error('Unhandled rejection:', event.reason);
  showRuntimeError(event.reason instanceof Error ? event.reason : new Error(String(event.reason)));
});

start().catch(showStartupError);
