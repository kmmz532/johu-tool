const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const base='http://127.0.0.1:8765/';
const repoRoot=path.resolve(__dirname,'..');
async function open(page){await page.goto(base);await expect(page.locator('#app')).toBeVisible({timeout:30000});}
test('SQLiteを起動して複数SQLと結果表示',async({page})=>{
 await open(page);await page.locator('#run-query').click();await expect(page.locator('#query-status')).toContainText('完了');await expect(page.locator('#table-list')).toContainText('users');await expect(page.locator('#query-results')).toContainText('Alice');await expect(page.locator('#query-results')).toContainText('Bob');
});
test('SQL実行後のDBをIndexedDBへ保存し再読み込みで復元',async({page})=>{
 await open(page);await page.locator('#sql-editor').fill("CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT); INSERT INTO notes(body) VALUES ('persisted');");await page.locator('#run-query').click();await expect(page.locator('#query-status')).toContainText('完了');await page.reload();await expect(page.locator('#app')).toBeVisible();await page.locator('#sql-editor').fill('SELECT body FROM notes;');await page.locator('#run-query').click();await expect(page.locator('#query-results')).toContainText('persisted');
});
test('新規DBの空スナップショットを開き、書き込み後に保存・復元できる',async({page})=>{
 await open(page);
 const readSnapshot=()=>page.evaluate(async()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('database-studio');
  request.onsuccess=()=>{const db=request.result;const tx=db.transaction('databases','readonly');const get=tx.objectStore('databases').getAll();get.onsuccess=()=>{const records=get.result.map(record=>({name:record.name,bytes:record.bytes?.byteLength??record.bytes?.length??0,header:Array.from(new Uint8Array(record.bytes).slice(0,16))}));resolve(records);db.close();};get.onerror=()=>reject(get.error);};
  request.onerror=()=>reject(request.error);
 }));
 let records=await readSnapshot();
 expect(records).toHaveLength(1);
 expect(records[0].bytes).toBe(0);
 await page.evaluate(async()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('database-studio');
  request.onsuccess=()=>{const db=request.result;const tx=db.transaction('databases','readwrite');const store=tx.objectStore('databases');const get=store.getAll();get.onsuccess=()=>{const record=get.result[0];record.invalidReason='SQLite形式のファイルではありません。';store.put(record);};tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};
  request.onerror=()=>reject(request.error);
 }));
 await page.reload();
 await expect(page.locator('#app')).toBeVisible();
 await expect(page.locator('#query-error')).toBeHidden();
 await page.locator('#sql-editor').fill("CREATE TABLE snapshot_check (value TEXT); INSERT INTO snapshot_check VALUES ('saved');");
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toContainText('完了');
 records=await readSnapshot();
 expect(records[0].bytes).toBeGreaterThanOrEqual(100);
 expect(String.fromCharCode(...records[0].header)).toBe('SQLite format 3\0');
 await page.reload();
 await expect(page.locator('#app')).toBeVisible();
 await page.locator('#sql-editor').fill('SELECT value FROM snapshot_check;');
 await page.locator('#run-query').click();
 await expect(page.locator('#query-results')).toContainText('saved');
});


test('SQLエラーを表示し入力を保持',async({page})=>{
 await open(page);const sql='SELECT * FROM missing_table;';await page.locator('#sql-editor').fill(sql);await page.locator('#run-query').click();await expect(page.locator('#query-error')).toBeVisible();await expect(page.locator('#sql-editor')).toHaveValue(sql);
});
test('データベースを作成して切り替え',async({page})=>{
 await open(page);await page.locator('#new-database').click();await page.locator('#new-name').fill('Second DB');await page.locator('#create-database').click();await expect(page.locator('.database-item[aria-current="true"] span')).toHaveText('Second DB');await page.locator('.database-item').first().click();await expect(page.locator('.database-item[aria-current="true"] span')).toHaveText('My database');
});
test('SQLiteファイルをエクスポートし再インポート',async({page})=>{
 await open(page);await page.locator('#sql-editor').fill("CREATE TABLE export_test (value TEXT); INSERT INTO export_test VALUES ('portable');");await page.locator('#run-query').click();const download=page.waitForEvent('download');await page.locator('#export-db').click();const file=await download;const path=await file.path();expect(file.suggestedFilename()).toContain('.sqlite');const buffer=await require('node:fs/promises').readFile(path);await page.locator('#import-button').click();await page.locator('#import-file').setInputFiles({name:file.suggestedFilename(),mimeType:'application/vnd.sqlite3',buffer});await expect(page.locator('.database-item[aria-current="true"] span')).toContainText('My database');await page.locator('#sql-editor').fill('SELECT value FROM export_test;');await page.locator('#run-query').click();await expect(page.locator('#query-results')).toContainText('portable');
});
test('スマートフォン幅で横にはみ出さない',async({page})=>{
 for(const width of [320,360,393,430]){await page.setViewportSize({width,height:800});await open(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);}
});
test('DB作成ダイアログをキャンセルしても作成されない',async({page})=>{
 await open(page);const before=await page.locator('.database-item').count();await page.locator('#new-database').click();await page.locator('[data-close]').first().click();await expect(page.locator('.database-item')).toHaveCount(before);
});

test('SQL履歴を保存して復元',async({page})=>{
 await open(page);const sql='SELECT 42 AS answer;';await page.locator('#sql-editor').fill(sql);await page.locator('#run-query').click();await expect(page.locator('#query-status')).toContainText('完了');await page.locator('#query-history').selectOption({index:1});await expect(page.locator('#restore-history')).toBeEnabled();await page.locator('#sql-editor').fill('SELECT 0;');await page.locator('#restore-history').click();await expect(page.locator('#sql-editor')).toHaveValue(sql);
});
test('CSVを新しいテーブルに取り込む',async({page})=>{
 await open(page);await page.locator('#import-data-button').click();await page.locator('#import-data-file').setInputFiles({name:'imported_people.csv',mimeType:'text/csv',buffer:Buffer.from('name,age\nAlice,31\nBob,28','utf8')});await expect(page.locator('#table-list')).toContainText('imported_people');await page.locator('#sql-editor').fill('SELECT name, age FROM imported_people ORDER BY name;');await page.locator('#run-query').click();await expect(page.locator('#query-results')).toContainText('Alice');await expect(page.locator('#query-results')).toContainText('31');
});
test('JSONを新しいテーブルに取り込む',async({page})=>{
 await open(page);await page.locator('#import-data-button').click();await page.locator('#import-data-file').setInputFiles({name:'json_people.json',mimeType:'application/json',buffer:Buffer.from('[{"name":"Carol","active":true},{"name":"Dan","active":false}]','utf8')});await expect(page.locator('#table-list')).toContainText('json_people');await page.locator('#sql-editor').fill('SELECT name FROM json_people ORDER BY name;');await page.locator('#run-query').click();await expect(page.locator('#query-results')).toContainText('Carol');await expect(page.locator('#query-results')).toContainText('Dan');
});
test('SQL結果をCSVとJSONでエクスポート',async({page})=>{
 await open(page);await page.locator('#sql-editor').fill("SELECT 'A, B' AS name, 7 AS score;");await page.locator('#run-query').click();const csvDownload=page.waitForEvent('download');await page.locator('#export-csv').click();expect((await csvDownload).suggestedFilename()).toBe('query-results.csv');const jsonDownload=page.waitForEvent('download');await page.locator('#export-json').click();expect((await jsonDownload).suggestedFilename()).toBe('query-results.json');
});

test('SQLエディターで選択した範囲だけを実行',async({page})=>{
 await open(page);const editor=page.locator('#sql-editor');const sql='CREATE TABLE selected_only (id INTEGER);\nCREATE TABLE not_selected (id INTEGER);';await editor.fill(sql);await editor.evaluate(el=>el.setSelectionRange(0,el.value.indexOf('\n')));await page.locator('#run-query').click();await expect(page.locator('#table-list')).toContainText('selected_only');await expect(page.locator('#table-list')).not.toContainText('not_selected');
});

test('SQL Workerで実行し、キャンセル時は実行前の状態へ戻す',async({page})=>{
 await open(page);
 await page.locator('#new-database').click();
 await page.locator('#new-name').fill('Second DB');
 await page.locator('#create-database').click();
 await page.locator('.database-item').first().click();
 const editor=page.locator('#sql-editor');
 await editor.fill('CREATE TABLE cancelled_change (id INTEGER); WITH RECURSIVE n(x) AS (VALUES(0) UNION ALL SELECT x+1 FROM n WHERE x<100000000) SELECT sum(x) FROM n;');
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toHaveText('実行中…');
 await page.locator('.database-item').nth(1).click();
 await expect(page.locator('.database-item[aria-current="true"] span')).toHaveText('My database');
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toHaveText('キャンセル済み');
 await editor.fill("SELECT name FROM sqlite_master WHERE type='table' AND name='cancelled_change';");
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toContainText('完了');
 await expect(page.locator('#query-results')).not.toContainText('cancelled_change');
});


test('不正なSQLiteファイルを開いても現在のDBを維持する',async({page})=>{
 await open(page);
 await page.locator('#sql-editor').fill("CREATE TABLE keep_me (value TEXT); INSERT INTO keep_me VALUES ('still here');");
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toContainText('完了');
 await page.locator('#import-button').click();
 await page.locator('#import-file').setInputFiles({name:'broken.sqlite',mimeType:'application/vnd.sqlite3',buffer:Buffer.from('not a sqlite database')});
 await expect(page.locator('#query-error')).toContainText('SQLiteデータベースを開けませんでした');
 await expect(page.locator('.database-item')).toHaveCount(1);
 await expect(page.locator('.database-item[aria-current="true"] span')).toHaveText('My database');
 await page.locator('#sql-editor').fill('SELECT value FROM keep_me;');
 await page.locator('#run-query').click();
 await expect(page.locator('#query-results')).toContainText('still here');
});

test('PWA manifestとアプリアイコンを配信する',async({page})=>{
 const response=await page.goto(base);
 expect(response.ok()).toBeTruthy();
 const manifest=await page.evaluate(async()=>{
  const link=document.querySelector('link[rel="manifest"]');
  const response=await fetch(link.href);
  return response.json();
 });
 expect(manifest.name).toBe('Database Studio');
 expect(manifest.display).toBe('standalone');
 expect(manifest.icons.some(icon=>icon.sizes==='192x192')).toBeTruthy();
 expect(manifest.icons.some(icon=>icon.sizes==='512x512')).toBeTruthy();
});
test('Font Awesome Freeのアイコンフォントを読み込む',async({page})=>{
 await open(page);
 const loaded=await page.evaluate(async()=>{
  const faces=await document.fonts.load('900 16px "Font Awesome 7 Free"');
  return faces.some(face=>face.status==='loaded');
 });
 expect(loaded).toBeTruthy();
 await expect(page.locator('button svg')).toHaveCount(0);
 await expect(page.locator('.button .fa-solid')).toHaveCount(0);
 await expect(page.locator('.button.has-icon')).toHaveCount(0);
 await expect(page.locator('#mobile-menu-button .fa-bars')).toHaveCount(1);
});

test('Service Workerでアプリシェルをキャッシュしオフライン起動できる',async({page,context})=>{
 await open(page);
 await page.evaluate(async()=>{
  await navigator.serviceWorker.ready;
  if(!navigator.serviceWorker.controller){
   await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
  }
 });
 const iconFontCached=await page.evaluate(async()=>{
  const faces=await document.fonts.load('900 16px "Font Awesome 7 Free"');
  return faces.some(face=>face.status==='loaded');
 });
 expect(iconFontCached).toBeTruthy();
 await context.setOffline(true);
 await page.reload();
 await expect(page.locator('#app')).toBeVisible({timeout:30000});
 await expect(page.locator('.database-item[aria-current="true"] span')).toHaveText('My database');
 const iconFontOffline=await page.evaluate(async()=>{
  const faces=await document.fonts.load('900 16px "Font Awesome 7 Free"');
  return faces.some(face=>face.status==='loaded');
 });
 expect(iconFontOffline).toBeTruthy();
 await page.locator('#sql-editor').fill('SELECT 7 AS offline_value;');
 await page.locator('#run-query').click();
 await expect(page.locator('#query-results')).toContainText('offline_value');
 await expect(page.locator('#query-results')).toContainText('7');
 await context.setOffline(false);
});


test('壊れた保存済みDBは一覧に残し、元データを保持して原因を表示する',async({page})=>{
 await page.goto(base);
 await page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{
   const request=indexedDB.open('database-studio',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('databases',{keyPath:'id'});
   request.onsuccess=()=>resolve(request.result);
   request.onerror=()=>reject(request.error);
  });
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('databases','readwrite');
   tx.objectStore('databases').put({id:'broken-snapshot',name:'壊れたDB',bytes:new Uint8Array([1,2,3])});
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
  });
  db.close();
 });
 await page.reload();
 await expect(page.locator('#app')).toBeVisible({timeout:30000});
 await expect(page.locator('.database-item')).toHaveCount(1);
 await expect(page.locator('.database-item').first()).toContainText('壊れたDB');
 await expect(page.locator('.database-item').first()).toHaveAttribute('title',/SQLite形式/);
 await expect(page.locator('#query-error')).toContainText('壊れたDB');
 await expect(page.locator('#query-error')).toContainText('SQLite形式');
 const stored=await page.evaluate(async()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('database-studio');
  request.onsuccess=()=>{const db=request.result;const tx=db.transaction('databases','readonly');const get=tx.objectStore('databases').get('broken-snapshot');get.onsuccess=()=>{resolve(get.result);db.close();};get.onerror=()=>reject(get.error);};
  request.onerror=()=>reject(request.error);
 }));
 expect(stored.invalidReason).toContain('SQLite形式');
 expect(Array.from(stored.bytes)).toEqual([1,2,3]);
});

test('一時的なDBオープン失敗では保存データを破損扱いにせず、再試行できる',async({page})=>{
 await open(page);
 await page.locator('#sql-editor').fill("CREATE TABLE retry_open (value TEXT); INSERT INTO retry_open VALUES ('kept');");
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toContainText('完了');
 await page.addInitScript(()=>{
  window.Worker=class extends EventTarget {
   constructor(){super();}
   postMessage({id}) {
    queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{id,error:{message:'temporary open failure'}}})));
   }
   terminate(){}
  };
 });
 await page.reload();
 await expect(page.locator('#app')).toBeVisible({timeout:30000});
 await expect(page.locator('.database-item')).toHaveCount(1);
 await expect(page.locator('.database-item').first()).toContainText('My database');
 await expect(page.locator('.database-item').first()).toHaveAttribute('title','temporary open failure');
 const record=await page.evaluate(async()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('database-studio');
  request.onsuccess=()=>{const db=request.result;const tx=db.transaction('databases','readonly');const get=tx.objectStore('databases').getAll();get.onsuccess=()=>{resolve(get.result[0]);db.close();};get.onerror=()=>reject(get.error);};
  request.onerror=()=>reject(request.error);
 }));
 expect(record.invalidReason).toBeUndefined();
 expect(new TextDecoder().decode(new Uint8Array(record.bytes).subarray(0,16))).toBe('SQLite format 3\\u0000');
});


test('起動エラー時にアプリキャッシュの復旧操作を表示する',async({page})=>{
 await page.addInitScript(()=>{
  window.Worker=class{constructor(){throw new Error('worker boot failed for cache test');}};
 });
 await page.goto(base);
 await expect(page.locator('#startup')).toContainText('起動できませんでした');
 await expect(page.getByRole('button',{name:'キャッシュを消して再読み込み'})).toBeVisible();
});

test('起動エラーの詳細をスマートフォンでも表示してコピーできる',async({page})=>{
 await page.addInitScript(()=>{
  window.Worker=class{constructor(){throw new Error('worker boot failed for diagnostics test');}};
 });
 await page.goto(base);
 await expect(page.locator('#startup')).toContainText('起動できませんでした');
 await expect(page.locator('.diagnostic-details')).toContainText('worker boot failed for diagnostics test');
 await expect(page.locator('.diagnostic-details')).toContainText('User-Agent:');
 await expect(page.locator('.diagnostic-details')).toContainText('スタックトレース:');
 await expect(page.getByRole('button',{name:'エラー情報をコピー'})).toBeVisible();
 expect(await page.locator('.diagnostic-details').evaluate(el=>getComputedStyle(el).userSelect)).toBe('text');
});


test('スマホはToolbar・Editor・Actionの3領域でDB一覧をドロワーに収める',async({page})=>{
 await page.setViewportSize({width:393,height:852});
 await open(page);
 await expect(page.locator('.topbar')).toBeVisible();
 await expect(page.locator('.editor-area')).toBeVisible();
 await expect(page.locator('.action-area')).toBeVisible();
 await expect(page.locator('#mobile-menu-button')).toBeVisible();
 const menuStyle=await page.locator('#mobile-menu-button').evaluate(el=>({display:getComputedStyle(el).display,visibility:getComputedStyle(el).visibility,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height}));
 expect(menuStyle).toMatchObject({display:'grid',visibility:'visible'});
 expect(menuStyle.width).toBeGreaterThanOrEqual(40);
 expect(menuStyle.height).toBeGreaterThanOrEqual(40);
 await expect(page.locator('#mobile-menu-button .fa-solid.fa-bars')).toBeVisible();
 await expect(page.locator('.topbar .brand')).toHaveText('Database Studio');
 await expect(page.locator('#app > .sidebar')).toBeHidden();
 await page.locator('#new-database').click();
 await page.locator('#new-name').fill('Mobile DB');
 await page.locator('#create-database').click();
 await page.locator('#mobile-menu-button').click();
 await expect(page.locator('#mobile-menu')).toBeVisible();
 await expect(page.locator('#mobile-menu .database-item')).toHaveCount(2);
 await page.locator('#mobile-menu .database-item').first().click();
 await expect(page.locator('#mobile-menu')).toBeHidden();
 await expect(page.locator('.database-item[aria-current="true"] span')).toHaveText('My database');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(393);
});
test('デスクトップはNavigation Bar・Sidebar・Main Panelの構造を維持する',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await open(page);
 await expect(page.locator('.topbar[aria-label="ナビゲーションバー"]')).toBeVisible();
 await expect(page.locator('#database-name')).toHaveCount(0);
 await expect(page.locator('.db-heading')).toContainText('エクスポート');
 await expect(page.locator('#app > .sidebar')).toBeVisible();
 await expect(page.locator('#app > .main-area[aria-label="メインパネル"]')).toBeVisible();
 await expect(page.locator('.mobile-menu-button')).toBeHidden();
 await expect(page.locator('.pane-controls')).toHaveCount(0);
 await expect(page.locator('.main-area > .editor-area')).toHaveCount(1);
 await expect(page.locator('.main-area > #action-splitter')).toHaveCount(1);
 await expect(page.locator('.main-area > #action-area')).toHaveCount(1);
 const layout=await page.evaluate(()=>{
  const sidebar=document.querySelector('#app > .sidebar').getBoundingClientRect();
  const editor=document.querySelector('.editor-area').getBoundingClientRect();
  const actions=document.querySelector('.action-area').getBoundingClientRect();
  return {sidebarRight:sidebar.right,editorLeft:editor.left,editorRight:editor.right,actionsLeft:actions.left};
 });
 expect(layout.sidebarRight).toBeLessThan(layout.editorLeft);
 expect(layout.editorRight).toBeLessThan(layout.actionsLeft);
});



test('中間幅ではエディターとアクションを縦に配置し、横はみ出しを防ぐ',async({page})=>{
 for(const width of [901,1024,1101,1119]){
  await page.setViewportSize({width,height:900});
  await open(page);
  const layout=await page.evaluate(()=>{
   const rect=selector=>document.querySelector(selector).getBoundingClientRect();
   const editor=rect('.editor-area'),actions=rect('.action-area');
   return {
    editorBottom:editor.bottom,
    actionsTop:actions.top,
    sidebarWidth:rect('#app > .sidebar').width,
    sidebarRight:rect('#app > .sidebar').right,
    mainLeft:rect('.main-area').left,
    pageWidth:document.documentElement.scrollWidth,
    sidebarSplitter:getComputedStyle(document.querySelector('#sidebar-splitter')).display,
    actionSplitter:getComputedStyle(document.querySelector('#action-splitter')).display
   };
  });
  expect(layout.editorBottom).toBeLessThanOrEqual(layout.actionsTop+1);
  expect(layout.sidebarWidth).toBeGreaterThanOrEqual(219);
  expect(layout.mainLeft-layout.sidebarRight).toBeGreaterThanOrEqual(16);
  expect(layout.pageWidth).toBeLessThanOrEqual(width);
  expect(layout.sidebarSplitter).toBe('none');
  expect(layout.actionSplitter).toBe('none');
 }
});
test('スマートフォン幅で操作ボタンが折り返され、横スクロールが発生しない',async({page})=>{
 for(const width of [320,360,390,420]){
  await page.setViewportSize({width,height:800}); await open(page);
  const metrics=await page.evaluate(()=>{
   const editor=document.querySelector('.editor-actions').getBoundingClientRect();
   const run=document.querySelector('#run-query').getBoundingClientRect();
   return {scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth,editorWidth:editor.width,runWidth:run.width};
  });
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.viewport);
  expect(metrics.runWidth).toBeGreaterThan(metrics.editorWidth*.8);
  await expect(page.locator('#mobile-menu-button')).toBeVisible();
 }
});
test('タブレットの長い結果領域は独立してスクロールできる',async({page})=>{
 await page.setViewportSize({width:1024,height:800}); await open(page);
 const metrics=await page.locator('#query-results').evaluate(el=>({overflowY:getComputedStyle(el).overflowY,maxHeight:getComputedStyle(el).maxHeight}));
 expect(['auto','scroll']).toContain(metrics.overflowY);
 expect(metrics.maxHeight).not.toBe('none');
});
test('1120px以上で3ペインのデスクトップ配置と幅調整を有効にする',async({page})=>{
 for(const width of [1152,1258,1440]){
  await page.setViewportSize({width,height:900});
  await open(page);
  await expect(page.locator('#sidebar-splitter')).toBeVisible();
  await expect(page.locator('#action-splitter')).toBeVisible();
  const layout=await page.evaluate(()=>{
   const rect=selector=>document.querySelector(selector).getBoundingClientRect();
   return {editorRight:rect('.editor-area').right,actionsLeft:rect('.action-area').left,pageWidth:document.documentElement.scrollWidth};
  });
  expect(layout.actionsLeft).toBeGreaterThan(layout.editorRight);
  expect(layout.pageWidth).toBeLessThanOrEqual(width);
 }
});
test('デスクトップのペインをドラッグとキーボードで調整し、幅を保存する',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await open(page);
 const sidebar=page.locator('#app > .sidebar');
 const sideSplitter=page.locator('#sidebar-splitter');
 const sideBefore=await sidebar.evaluate(el=>el.getBoundingClientRect().width);
 const sideBox=await sideSplitter.boundingBox();
 await page.mouse.move(sideBox.x+sideBox.width/2,sideBox.y+30);
 await page.mouse.down();
 await page.mouse.move(sideBox.x+sideBox.width/2+56,sideBox.y+30);
 await page.mouse.up();
 await expect.poll(()=>sidebar.evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(sideBefore+40);
 const afterDrag=await sidebar.evaluate(el=>el.getBoundingClientRect().width);
 await sideSplitter.focus();
 await page.keyboard.press('ArrowRight');
 await expect.poll(()=>sidebar.evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(afterDrag+8);

 const action=page.locator('#action-area');
 const actionSplitter=page.locator('#action-splitter');
 const actionBefore=await action.evaluate(el=>el.getBoundingClientRect().width);
 const actionBox=await actionSplitter.boundingBox();
 await page.mouse.move(actionBox.x+actionBox.width/2,actionBox.y+30);
 await page.mouse.down();
 await page.mouse.move(actionBox.x+actionBox.width/2-56,actionBox.y+30);
 await page.mouse.up();
 await expect.poll(()=>action.evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(actionBefore+40);

 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('database-studio:workbench-layout:v1')));
 expect(saved.sidebarWidth).toBeGreaterThan(sideBefore+40);
 expect(saved.actionWidth).toBeGreaterThan(actionBefore+40);
 await page.reload();
 await expect(page.locator('#app')).toBeVisible();
 await expect.poll(()=>sidebar.evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThan(sideBefore+40);
});

test('デスクトップでは余分なペイン切替ボタンを置かず、分割バーで幅を調整できる',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await open(page);
 await expect(page.locator('.pane-controls')).toHaveCount(0);
 await expect(page.locator('#sidebar-splitter')).toBeVisible();
 await expect(page.locator('#action-splitter')).toBeVisible();
});

test('モバイルではデスクトップ用のペイン分割操作を表示しない',async({page})=>{
 await page.setViewportSize({width:393,height:852});
 await open(page);
 await expect(page.locator('#sidebar-splitter')).toBeHidden();
 await expect(page.locator('#action-splitter')).toBeHidden();
 await expect(page.locator('#toggle-sidebar')).toHaveCount(0);
 await page.locator('#mobile-menu-button').click();
 await expect(page.locator('#mobile-menu .database-item').first()).toBeVisible();
});

test('タブレット幅でもハンバーガーとアプリ名を表示する',async({page})=>{
 await page.setViewportSize({width:768,height:900});
 await open(page);
 await expect(page.locator('#mobile-menu-button')).toBeVisible();
 await expect(page.locator('.topbar .brand')).toHaveText('Database Studio');
 await expect(page.locator('#app > .sidebar')).toBeHidden();
 await page.locator('#mobile-menu-button').click();
 await expect(page.locator('#mobile-menu')).toBeVisible();
 await page.locator('#close-mobile-menu').click();
 await expect(page.locator('#mobile-menu')).toBeHidden();
});

test('左上のハンバーガーから開き、Androidの戻る操作でドロワーを閉じられる',async({page})=>{
 await page.setViewportSize({width:393,height:852});
 await open(page);
 const drawer=page.locator('#mobile-menu');
 await page.locator('#mobile-menu-button').click();
 await expect(drawer).toBeVisible();
 await expect(page.locator('.drawer-header')).toHaveCount(0);
 await expect(drawer.locator('#drawer-databases-heading')).toBeVisible();
 await expect(drawer.locator('.database-item')).toHaveCSS('min-height','42px');
 await expect(page.locator('#close-mobile-menu')).toBeVisible();
 const rect=await drawer.evaluate(el=>el.getBoundingClientRect().toJSON());
 expect(rect.left).toBeGreaterThanOrEqual(-1);
 expect(rect.left).toBeLessThan(2);
 expect(rect.width).toBeLessThanOrEqual(320);
 await page.keyboard.press('Escape');
 await expect(drawer).toBeHidden();
});
test('モバイルドロワーは開閉時にスライドし、背景もフェードする',async({page})=>{
 await page.setViewportSize({width:393,height:852});
 await open(page);
 const drawer=page.locator('#mobile-menu');
 await page.locator('#mobile-menu-button').click();
 const opening=await drawer.evaluate(el=>el.getAnimations().map(animation=>animation.animationName));
 expect(opening).toContain('drawer-enter');
 const backdrop=await drawer.evaluate(el=>getComputedStyle(el,'::backdrop').animationName);
 expect(backdrop).toContain('drawer-backdrop-enter');
 await expect(drawer).toBeVisible();
 await page.locator('#close-mobile-menu').click();
 const closing=await drawer.evaluate(el=>el.getAnimations().map(animation=>animation.animationName));
 expect(closing).toContain('drawer-exit');
 await expect(drawer).toBeHidden();
});
test('ドロワーのスクリーン外側をタップすると閉じる',async({page})=>{
 await page.setViewportSize({width:393,height:852});
 await open(page);
 const drawer=page.locator('#mobile-menu');
 await page.locator('#mobile-menu-button').click();
 await expect(drawer).toBeVisible();
 await page.mouse.click(380,400);
 await expect(drawer).toBeHidden();
});
test('アプリ本体は初期化後に短いトランジションで表示される',async({page})=>{
 await page.goto(base);
 await expect(page.locator('#app')).toBeVisible({timeout:30000});
 const animation=await page.locator('#app').evaluate(el=>getComputedStyle(el).animationName);
 expect(animation).toContain('workspace-enter');
});

test('930px幅では結果を優先し、テーブルとデータを並べて表示する',async({page})=>{
 await page.setViewportSize({width:930,height:941});
 await open(page);
 await page.locator('#sql-editor').fill("CREATE TABLE tablet_layout (id INTEGER, label TEXT); INSERT INTO tablet_layout VALUES (1, 'visible');");
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toContainText('完了');
 await page.locator('#table-list button[data-table="tablet_layout"]').click();
 await page.locator('#sql-editor').fill('SELECT * FROM tablet_layout;');
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toContainText('完了');
 await expect(page.locator('#data-card')).toBeVisible();
 const layout=await page.evaluate(()=>{
  const rect=selector=>document.querySelector(selector).getBoundingClientRect();
  const result=rect('.result-card'),schema=rect('.schema-card'),data=rect('.data-card');
  return {
   resultWidth:result.width,
   schemaTop:schema.top,
   dataTop:data.top,
   schemaLeft:schema.left,
   dataLeft:data.left,
   buttonRadius:getComputedStyle(document.querySelector('#run-query')).borderRadius
  };
 });
 expect(layout.resultWidth).toBeGreaterThan(400);
 expect(Math.abs(layout.schemaTop-layout.dataTop)).toBeLessThan(8);
 expect(layout.dataLeft).toBeGreaterThan(layout.schemaLeft);
 expect(layout.buttonRadius).toBe('8px');
});



test('SQLの主要操作は実行ボタン1つに集約し、補助操作はメニューに収納する',async({page})=>{
 await page.setViewportSize({width:393,height:852});
 await open(page);
 await expect(page.locator('#run-query')).toBeVisible();
 await expect(page.locator('#cancel-query')).toHaveCount(0);
 await expect(page.locator('#sample-query')).toBeHidden();
 await expect(page.locator('#import-data-button')).toBeHidden();
 const menu=page.locator('.editor-tools-menu');
 await menu.locator('summary').click();
 await expect(page.locator('#sample-query')).toBeVisible();
 await expect(page.locator('#import-data-button')).toBeVisible();
 await page.locator('#sample-query').click();
 await expect(menu).not.toHaveAttribute('open','');
 await expect(page.locator('#sql-editor')).toContainText('CREATE TABLE');
});
test('実行と停止は同じボタンで切り替わる',async({page})=>{
 await open(page);
 await page.locator('#sql-editor').fill('WITH RECURSIVE cnt(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM cnt WHERE x<100000000) SELECT sum(x) FROM cnt;');
 await page.locator('#run-query').click();
 await expect(page.locator('#run-query-label')).toHaveText('停止');
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toContainText('キャンセル済み');
 await expect(page.locator('#run-query-label')).toHaveText('実行');
});

test('スマートフォンの通常表示でSQL・結果・テーブル・データを1画面に収める',async({page})=>{
 for(const viewport of [{width:393,height:852},{width:360,height:800}]){
  await page.setViewportSize(viewport);
  await open(page);
  await page.locator('#sql-editor').fill("CREATE TABLE mobile_layout (id INTEGER, label TEXT); INSERT INTO mobile_layout VALUES (1, 'visible');");
  await page.locator('#run-query').click();
  await expect(page.locator('#query-status')).toContainText('完了');
  await page.locator('#table-list button[data-table="mobile_layout"]').click();
  await page.locator('#sql-editor').fill('SELECT * FROM mobile_layout;');
  await page.locator('#run-query').click();
  await expect(page.locator('#query-status')).toContainText('完了');
  await expect(page.locator('#result-card')).toBeVisible();
  await expect(page.locator('#schema-card')).toBeVisible();
  await expect(page.locator('#data-card')).toBeVisible();
  const layout=await page.evaluate(()=>{
   const box=selector=>document.querySelector(selector).getBoundingClientRect();
   return {
    viewportHeight:innerHeight,
    documentHeight:document.documentElement.scrollHeight,
    editorBottom:box('.editor-area').bottom,
    actionsBottom:box('.action-area').bottom,
    result:box('.result-card').toJSON(),
    schema:box('.schema-card').toJSON(),
    data:box('.data-card').toJSON(),
    editorHeight:box('#sql-editor').height
   };
  });
  expect(layout.documentHeight).toBeLessThanOrEqual(layout.viewportHeight);
  expect(layout.editorBottom).toBeLessThanOrEqual(layout.viewportHeight);
  expect(layout.actionsBottom).toBeLessThanOrEqual(layout.viewportHeight);
  expect(layout.result.height).toBeGreaterThanOrEqual(72);
  expect(layout.schema.height).toBeGreaterThanOrEqual(100);
  expect(layout.data.height).toBeGreaterThanOrEqual(100);
  expect(layout.editorHeight).toBeGreaterThanOrEqual(96);
 }
});


test('アプリ・Service Worker・WorkerのリリースIDを揃える',async()=>{
 const html=fs.readFileSync(path.join(repoRoot,'index.html'),'utf8');
 const app=fs.readFileSync(path.join(repoRoot,'app.js'),'utf8');
 const worker=fs.readFileSync(path.join(repoRoot,'database-worker.js'),'utf8');
 const sw=fs.readFileSync(path.join(repoRoot,'sw.js'),'utf8');
 const appVersion=html.match(/src="\.\/app\.js\?v=([^"]+)"/)?.[1];
 const styleVersion=html.match(/href="\.\/assets\/style\.css\?v=([^"]+)"/)?.[1];
 expect(appVersion).toBeTruthy();
 expect(styleVersion).toBe(appVersion);
 expect(sw).toContain("const BUILD_VERSION = '"+appVersion+"';");
 expect(sw).toContain('./app.js?v=\u0024{BUILD_VERSION}');
 expect(sw).toContain('./database-worker.js?v=\u0024{BUILD_VERSION}');
 expect(sw).toContain('./assets/style.css?v=\u0024{BUILD_VERSION}');
 expect(app).toContain('DATABASE_WORKER_URL.search = APP_MODULE_URL.search;');
 expect(worker).toContain('databaseWorkerUrl.search = new URL(self.location.href).search;');
});

test('Service Workerはキャッシュから返すWorkerスクリプトにもCOEPを付ける',async()=>{
 const handlers=new Map();
 const cachedSource='self.onmessage = () => {};';
 const cache={match:async()=>new Response(cachedSource),put:async()=>{}};
 const context=vm.createContext({
  URL,Headers,Response,
  self:{location:{origin:'https://example.test'},addEventListener:(name,handler)=>handlers.set(name,handler)},
  caches:{open:async()=>cache},
  fetch:async()=>new Response('network source')
 });
 vm.runInContext(fs.readFileSync(path.join(repoRoot,'sw.js'),'utf8'),context);
 let responsePromise;
 handlers.get('fetch')({
  request:{method:'GET',url:'https://example.test/low-latte/database-worker.js?v=20261222-12',mode:'same-origin',destination:'worker'},
  respondWith:value=>{responsePromise=value;}
 });
 const response=await responsePromise;
 expect(response.headers.get('Cross-Origin-Embedder-Policy')).toBe('credentialless');
 expect(await response.text()).toBe(cachedSource);
});

test('Service Worker更新時に旧キャッシュだけを削除する',async()=>{
 const handlers=new Map(),deleted=[];
 const swSource=fs.readFileSync(path.join(repoRoot,'sw.js'),'utf8');
 const currentVersion=swSource.match(/const BUILD_VERSION = '([^']+)'/)?.[1];
 expect(currentVersion).toBeTruthy();
 const cacheNames=[
  'database-studio-shell-v41','database-studio-runtime-v41',
  'database-studio-shell-'+currentVersion,'database-studio-runtime-'+currentVersion,
  'unrelated-app-cache'
 ];
 const context=vm.createContext({
  self:{
   location:{origin:'https://example.test'},
   clients:{claim:async()=>{}},
   addEventListener:(name,handler)=>handlers.set(name,handler)
  },
  caches:{
   keys:async()=>cacheNames,
   delete:async name=>{deleted.push(name);return true;}
  }
 });
 vm.runInContext(fs.readFileSync(path.join(repoRoot,'sw.js'),'utf8'),context);
 let activation;
 handlers.get('activate')({waitUntil:value=>{activation=value;}});
 await activation;
 expect(deleted).toEqual(['database-studio-shell-v41','database-studio-runtime-v41']);
});

test('Worker起動失敗では保存DBを破損扱いにせず元データを保持する',async({page})=>{
 await open(page);
 await page.locator('#sql-editor').fill("CREATE TABLE worker_recovery (value TEXT); INSERT INTO worker_recovery VALUES ('preserved');");
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toContainText('完了');
 await page.addInitScript(()=>{
  window.Worker=class extends EventTarget{
   constructor(url){super();this.url=String(url);}
   postMessage(){
    queueMicrotask(()=>{
     const event=new Event('error');
     Object.defineProperties(event,{
      message:{value:'simulated worker response block'},
      filename:{value:this.url},
      lineno:{value:17},
      colno:{value:4}
     });
     this.dispatchEvent(event);
    });
   }
   terminate(){}
  };
 });
 await page.reload();
 await expect(page.locator('#startup')).toContainText('起動できませんでした');
 await expect(page.locator('.startup-message')).toContainText('simulated worker response block');
 const html=fs.readFileSync(path.join(repoRoot,'index.html'),'utf8');
 const releaseVersion=html.match(/src="\.\/app\.js\?v=([^"]+)"/)?.[1];
 await expect(page.locator('.diagnostic-details')).toContainText('database-worker.js?v='+releaseVersion);
 await expect(page.locator('.diagnostic-details')).toContainText('Worker position: 17:4');
 const record=await page.evaluate(async()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('database-studio');
  request.onsuccess=()=>{
   const db=request.result,tx=db.transaction('databases','readonly');
   const get=tx.objectStore('databases').getAll();
   get.onsuccess=()=>{resolve(get.result[0]);db.close();};
   get.onerror=()=>reject(get.error);
  };
  request.onerror=()=>reject(request.error);
 }));
 expect(record.invalidReason).toBeUndefined();
 expect(new TextDecoder().decode(new Uint8Array(record.bytes).subarray(0,16))).toBe('SQLite format 3\u0000');
 expect(record.bytes.byteLength).toBeGreaterThan(100);
});


test('ノートPCからワイド画面までワークスペースが幅を使い、エディターと結果を横並びにする',async({page})=>{
 for(const width of [1152,1258,1440,1887,2560]){
  await page.setViewportSize({width,height:936});
  await open(page);
  const layout=await page.evaluate(()=>{
   const element=selector=>document.querySelector(selector);
   const box=selector=>element(selector).getBoundingClientRect();
   const main=box('main'),app=box('#app'),workspace=box('.main-area');
   const editorElement=element('.editor-area'),actionsElement=element('#action-area');
   const splitterElement=element('#action-splitter');
   const editor=editorElement.getBoundingClientRect(),actions=actionsElement.getBoundingClientRect();
   const grid=getComputedStyle(element('.main-area'));
   return {
    viewportWidth:innerWidth,
    appWidth:app.width,
    appRight:app.right,
    mainRight:main.right,
    workspaceWidth:workspace.width,
    workspaceDisplay:grid.display,
    workspaceColumns:grid.gridTemplateColumns,
    editorParent:editorElement.parentElement?.className,
    actionsParent:actionsElement.parentElement?.className,
    actionColumn:getComputedStyle(actionsElement).gridColumnStart,
    splitterColumn:getComputedStyle(splitterElement).gridColumnStart,
    wideBreakpoint:matchMedia('(min-width: 1120px)').matches,
    editorRight:editor.right,
    actionsLeft:actions.left,
    actionsRight:actions.right,
    scrollWidth:document.documentElement.scrollWidth
   };
  });
  expect(layout.wideBreakpoint).toBe(true);
  expect(layout.workspaceDisplay).toBe('grid');
  expect(layout.workspaceColumns.split(' ').length).toBe(3);
  expect(layout.editorParent).toBe('main-area');
  expect(layout.actionsParent).toBe('main-area');
  expect(layout.actionColumn).toBe('3');
  expect(layout.splitterColumn).toBe('2');
  expect(layout.appWidth).toBeGreaterThan(Math.min(width*.9,1800));
  expect(layout.mainRight-layout.appRight).toBeLessThanOrEqual(40);
  expect(layout.workspaceWidth).toBeGreaterThan(width*.5);
  expect(layout.actionsLeft).toBeGreaterThan(layout.editorRight);
  expect(layout.appRight-layout.actionsRight).toBeLessThanOrEqual(2);
  expect(layout.scrollWidth).toBeLessThanOrEqual(width);
 }
});


test('空の結果・テーブル・データパネルは内容ができるまで表示しない',async({page})=>{
 await open(page);
 await expect(page.locator('#result-card')).toBeHidden();
 await expect(page.locator('#schema-card')).toBeHidden();
 await expect(page.locator('#data-card')).toBeHidden();
 await page.locator('#sql-editor').fill('CREATE TABLE panel_visibility (value TEXT);');
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toContainText('完了');
 await expect(page.locator('#schema-card')).toBeVisible();
 await expect(page.locator('#result-card')).toBeHidden();
 await expect(page.locator('#data-card')).toBeHidden();
 await page.locator('#table-list button[data-table="panel_visibility"]').click();
 await expect(page.locator('#data-card')).toBeVisible();
 await expect(page.locator('#clear-table-selection')).toBeVisible();
 await page.locator('#table-list button[data-table="panel_visibility"]').click();
 await expect(page.locator('#data-card')).toBeHidden();
 await expect(page.locator('#clear-table-selection')).toBeHidden();
 await expect(page.locator('#table-list button[data-table="panel_visibility"]')).toHaveAttribute('aria-pressed','false');
});

test('データパネルの解除ボタンで選択テーブルを解除できる',async({page})=>{
 await open(page);
 await page.locator('#sql-editor').fill('CREATE TABLE clear_selection (value TEXT);');
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toContainText('完了');
 await page.locator('#table-list button[data-table="clear_selection"]').click();
 await expect(page.locator('#data-card')).toBeVisible();
 await page.locator('#clear-table-selection').click();
 await expect(page.locator('#data-card')).toBeHidden();
 await expect(page.locator('#table-list button[data-table="clear_selection"]')).toHaveAttribute('aria-pressed','false');
});

test('SELECT結果があるときだけ結果パネルを表示する',async({page})=>{
 await open(page);
 await page.locator('#sql-editor').fill('SELECT 1 AS value;');
 await page.locator('#run-query').click();
 await expect(page.locator('#result-card')).toBeVisible();
 await expect(page.locator('#query-results')).toContainText('1');
 await page.locator('#sql-editor').fill('CREATE TABLE result_visibility (value TEXT);');
 await page.locator('#run-query').click();
 await expect(page.locator('#result-card')).toBeHidden();
});


test('SQL実行後も選択中のテーブルデータを表示し続ける',async({page})=>{
 await open(page);
 await page.locator('#sql-editor').fill('CREATE TABLE keep_selection (value TEXT); INSERT INTO keep_selection VALUES (\'before\');');
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toContainText('完了');
 await page.locator('#table-list button[data-table="keep_selection"]').click();
 await expect(page.locator('#data-card')).toBeVisible();
 await expect(page.locator('#table-data')).toContainText('before');
 await page.locator('#sql-editor').fill("INSERT INTO keep_selection VALUES ('after');");
 await page.locator('#run-query').click();
 await expect(page.locator('#query-status')).toContainText('完了');
 await expect(page.locator('#data-card')).toBeVisible();
 await expect(page.locator('#data-title')).toHaveText('keep_selection');
 await expect(page.locator('#table-data')).toContainText('after');
});
