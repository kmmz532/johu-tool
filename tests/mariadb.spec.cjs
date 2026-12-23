const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const path=require('node:path');

test('MariaDB pthread worker runtime is exposed through a same-origin URL',async()=>{
  const root=path.resolve(__dirname,'..');
  const entry=fs.readFileSync(path.join(root,'mariadb-engine-worker.js'),'utf8');
  const serviceWorker=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  expect(entry).toContain("new URL('./mariadb-engine-runtime.js', self.location.href)");
  expect(entry).toContain("if (path.endsWith('lite4mariadb.js')) return PTHREAD_WORKER_URL");
  expect(serviceWorker).toContain("url.pathname.endsWith('/mariadb-engine-runtime.js')");
  expect(serviceWorker).toContain("https://cdn.jsdelivr.net/npm/lite4mariadb@0.1.2/dist/lite4mariadb.js");
  expect(html).toMatch(/worker-src 'self' blob:/);
  expect(html).not.toMatch(/worker-src[^;]*https:\/\/cdn\.jsdelivr\.net/);
});

test('MariaDB WASM: create, query, persist, export and restore',async({page})=>{
  test.setTimeout(300000);
  await page.goto('http://127.0.0.1:8765/');
  await expect(page.locator('#startup')).toBeHidden({timeout:90000});
  await page.evaluate(async()=>{ await navigator.serviceWorker.ready; });
  await page.reload();
  await expect(page.locator('#startup')).toBeHidden({timeout:90000});
  await expect.poll(()=>page.evaluate(()=>crossOriginIsolated),{timeout:90000}).toBe(true);

  await page.locator('#new-database').click();
  await page.locator('#new-name').fill('MariaDB source');
  await page.locator('#new-engine').selectOption('mariadb');
  await page.locator('#create-database').click();
  await expect(page.locator('#database-list')).toContainText('MariaDB source',{timeout:150000});

  await page.locator('#sql-editor').fill(
    "CREATE TABLE maria_rows (id INT PRIMARY KEY, label VARCHAR(80), enabled BOOLEAN) ENGINE=InnoDB; " +
    "INSERT INTO maria_rows VALUES (1, 'MariaDB WASM', TRUE); " +
    "SELECT * FROM maria_rows;"
  );
  await page.locator('#run-query').click();
  await expect(page.locator('#query-status')).toContainText('完了',{timeout:150000});
  await expect(page.locator('#query-results')).toContainText('MariaDB WASM');
  await expect(page.locator('#table-list')).toContainText('maria_rows');
  await page.locator('#table-list').getByRole('button').filter({hasText:'maria_rows'}).click();
  await expect(page.locator('#table-data')).toContainText('MariaDB WASM');

  const secondPage=await page.context().newPage();
  await secondPage.goto('http://127.0.0.1:8765/');
  await expect(secondPage.locator('#startup')).toBeHidden({timeout:150000});
  await secondPage.locator('#database-list').getByRole('button').filter({hasText:'MariaDB source'}).click();
  await expect(secondPage.locator('#query-error')).toContainText('別のタブ',{timeout:30000});
  await secondPage.close();

  await page.locator('#import-data-file').setInputFiles({
    name:'maria-import.csv',
    mimeType:'text/csv',
    buffer:Buffer.from('id,label\\n1,from csv')
  });
  await expect(page.locator('#query-status')).toContainText('取り込みました',{timeout:120000});
  await expect(page.locator('#table-list')).toContainText('maria_import');

  await page.locator('#import-data-file').setInputFiles({
    name:'maria-flags.json',
    mimeType:'application/json',
    buffer:Buffer.from('[{"id":1,"enabled":true}]')
  });
  await expect(page.locator('#query-status')).toContainText('取り込みました',{timeout:120000});
  await page.locator('#sql-editor').fill('SELECT enabled FROM maria_flags;');
  await page.locator('#run-query').click();
  await expect(page.locator('#query-results')).toContainText('1',{timeout:120000});

  await page.reload();
  await expect(page.locator('#startup')).toBeHidden({timeout:150000});
  await page.locator('#database-list').getByRole('button').filter({hasText:'MariaDB source'}).click();
  await expect(page.locator('#table-list')).toContainText('maria_rows',{timeout:150000});
  await page.locator('#sql-editor').fill('SELECT label FROM maria_rows WHERE id = 1;');
  await page.locator('#run-query').click();
  await expect(page.locator('#query-results')).toContainText('MariaDB WASM',{timeout:150000});

  const downloadPromise=page.waitForEvent('download');
  await page.locator('#export-db').click();
  const download=await downloadPromise;
  expect(download.suggestedFilename()).toBe('MariaDB source.mariadb.tar.gz');
  const stream=await download.createReadStream();
  const chunks=[];
  for await (const chunk of stream) chunks.push(chunk);
  const backup=Buffer.concat(chunks);

  await page.locator('#import-file').setInputFiles({
    name:'MariaDB restored.mariadb.tar.gz',
    mimeType:'application/gzip',
    buffer:backup
  });
  await expect(page.locator('#database-list')).toContainText('MariaDB restored',{timeout:150000});
  await page.locator('#sql-editor').fill('SELECT label FROM maria_rows;');
  await page.locator('#run-query').click();
  await expect(page.locator('#query-results')).toContainText('MariaDB WASM',{timeout:150000});
});
