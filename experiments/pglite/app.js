const $ = id => document.getElementById(id);
const databaseId = new URLSearchParams(location.search).get('db') || 'default';
const worker = new Worker('./worker.js', { type: 'module' });
let requestId = 0;
const pending = new Map();

worker.addEventListener('message', ({ data }) => {
  const request = pending.get(data.id);
  if (!request) return;
  pending.delete(data.id);
  if (data.error) request.reject(new Error(data.error.message));
  else request.resolve(data.result);
});
worker.addEventListener('error', event => {
  for (const request of pending.values()) request.reject(new Error(event.message));
  pending.clear();
  setStatus('Workerエラー');
});

function call(type, payload = {}) {
  return new Promise((resolve, reject) => {
    const id = ++requestId;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, type, payload });
  });
}
function setStatus(value) { $('status').textContent = value; }
function normalize(value) {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return 'bytea (' + value.byteLength + ' bytes)';
  if (value && typeof value === 'object') return JSON.stringify(value);
  return value;
}
function render(results) {
  $('result').textContent = JSON.stringify(results.map(result => ({
    command: result.command,
    affectedRows: result.affectedRows,
    columns: result.columns,
    rows: result.rows.map(row => row.map(normalize))
  })), null, 2);
}
$('run').addEventListener('click', async () => {
  $('run').disabled = true;
  $('error').hidden = true;
  setStatus('実行中…');
  try {
    const results = await call('exec', { sql: $('sql').value });
    render(results);
    setStatus('完了');
  } catch (error) {
    $('error').textContent = error.message;
    $('error').hidden = false;
    setStatus('エラー');
  } finally {
    $('run').disabled = false;
  }
});
$('export').addEventListener('click', async () => {
  $('export').disabled = true;
  try {
    const bytes = await call('export');
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/gzip' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'pglite-database.tar.gz';
    anchor.click();
    URL.revokeObjectURL(url);
  } catch (error) {
    $('error').textContent = error.message;
    $('error').hidden = false;
  } finally {
    $('export').disabled = false;
  }
});
call('open', { databaseId }).then(() => {
  setStatus('準備完了');
  $('run').disabled = false;
  $('export').disabled = false;
}).catch(error => {
  $('error').textContent = error.message;
  $('error').hidden = false;
  setStatus('起動エラー');
});
