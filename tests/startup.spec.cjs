const {test,expect}=require('@playwright/test');
const {open,imageFile}=require('./image-fixture.cjs');
test('起動時に外部依存を取得せず、画像未選択なら実行不可',async({page})=>{
 const external=[];page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:8765/')&&!r.url().startsWith('blob:'))external.push(r.url());});
 await open(page);await expect(page.locator('#run')).toBeDisabled();expect(external).toEqual([]);
});
test('不正な画像を失敗表示し保存しない',async({page})=>{
 await open(page);await page.locator('#files').setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('invalid')});
 await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('失敗 1枚');await expect(page.locator('#zip')).toBeDisabled();
});
test('無効設定・不正形式を拒否する',async({page})=>{
 await open(page);await page.locator('#files').setInputFiles({name:'bad.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg/>')});
 await expect(page.locator('#notice')).toContainText('1枚を追加できません');
 await page.locator('#files').setInputFiles(await imageFile(page));await page.locator('#edge').fill('0');await expect(page.locator('#run')).toBeDisabled();
});

test('全公開ページのOGPとmanifest、アイコンを検証する',async({request,page})=>{
 const config=require('../scripts/converter-pages.json'),routes=require('../scripts/generate-converters.cjs').routesFor(config),root='http://127.0.0.1:8765/';
 const sitemap=await (await request.get(root+'sitemap.xml')).text();
 const raw=await (await request.get(root+'assets/pwa-release.js')).text();const release=JSON.parse(raw.slice('const RELEASE='.length).trim().replace(/;$/,''));
 for(const path of ['','convert/','gif-maker/','gif-splitter/',...routes.map(r=>'convert/'+r.slug+'/')]){
  const res=await request.get(root+path);expect(res.ok()).toBe(true);const html=await res.text();
  expect(html).toContain('property="og:url" content="'+config.base+path+'"');expect(html).toContain('rel="manifest"');expect(html).toContain('<meta name="rasterrelay-release" content="'+release.version+'">');for(const ref of html.matchAll(/\.(?:js|css)\?v=([\w-]+)/g))expect(ref[1]).toBe(release.version);expect(sitemap).toContain('<loc>'+config.base+path+'</loc>');
  if(path)expect(html).toContain('"@type":"BreadcrumbList"');
 }
 const m=await (await request.get(root+'manifest.webmanifest')).json();expect(m.scope).toBe('./');expect(m.start_url).toBe('./');
 for(const [path,w,h] of [['assets/icon-48.png',48,48],['assets/apple-touch-icon.png',180,180],['assets/icon-192.png',192,192],['assets/icon-512.png',512,512],['assets/ogp.png',1200,630]]){
  await page.goto(root+path);expect(await page.locator('img').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]})).toEqual([w,h]);
 }
});
test('PWA: サブディレクトリ公開・実サーバー停止・基本変換・未訪問ページ',async({page})=>{
 // Chromium's context offline emulation does not reliably disable worker-originated fetches.
 // Use an isolated real HTTP origin, then stop its server.
 const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
 const root=path.resolve(require('node:fs').existsSync('_site/index.html')?'_site':'.');
 const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
 const requests=[];let nextRelease=false;
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(!url.pathname.startsWith('/low-latte/')){res.writeHead(404);res.end();return;}
   let relative=url.pathname.slice('/low-latte/'.length);if(!relative||relative.endsWith('/'))relative+='index.html';
   const file=path.resolve(root,relative);if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
   let bytes=await fs.readFile(file);if(nextRelease&&relative==='convert/png-to-ico/index.html')bytes=Buffer.from(bytes.toString().replace(/(<meta name="rasterrelay-release" content=")[^"]+/, '$1future-release'));requests.push(url.pathname);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(bytes);
  }catch{res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port,base=origin+'/low-latte/';
 let stopped=false;
 const stop=async()=>{if(stopped)return;stopped=true;await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});};
 try{
  await page.goto(base);await expect(page.locator('#workspace')).toBeVisible();
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await expect.poll(()=>page.evaluate(()=>navigator.serviceWorker.controller?.scriptURL)).toBe(base+'sw.js');
  expect(await page.evaluate(async()=> (await navigator.serviceWorker.ready).scope)).toBe(base);
  await page.goto(base+'convert/png-to-ico/');await expect(page.locator('#workspace')).toBeVisible();
  await expect.poll(()=>page.evaluate(async url=>Boolean(await caches.match(url)),base+'convert/png-to-ico/')).toBe(true);
  expect(requests).not.toContain('/low-latte/convert/jpg-to-webp/');
  expect(await page.evaluate(async url=>Boolean(await caches.match(url)),base+'convert/jpg-to-webp/')).toBe(false);
  const cached=await page.evaluate(async url=>(await caches.match(url)).text(),base+'convert/png-to-ico/');
  nextRelease=true;await page.reload();await expect(page.locator('meta[name=rasterrelay-release]')).toHaveAttribute('content','future-release');
  expect(await page.evaluate(async url=>(await caches.match(url)).text(),base+'convert/png-to-ico/')).toBe(cached);
  await stop();
  await page.reload();
  await expect(page.locator('meta[name=rasterrelay-release]')).not.toHaveAttribute('content','future-release');await expect(page.locator('#workspace')).toBeVisible();
  await page.locator('#files').setInputFiles(await imageFile(page,'offline.png',32,24));await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
  await page.goto(base);await expect(page.locator('#workspace')).toBeVisible();
  await page.goto(base+'convert/jpg-to-webp/');await expect(page).toHaveURL(base+'offline.html');await expect(page.getByRole('heading',{name:'このページはまだオフラインで利用できません'})).toBeVisible();
 }finally{await stop();}
});


test('大きな加工結果は一覧サムネイルのみ縮小する',async({page})=>{
 await open(page);await page.locator('#files').setInputFiles(await imageFile(page,'large.png',800,600));await page.locator('#format').selectOption('image/png');await page.locator('#target').fill('0');await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
 expect(await page.locator('.thumb').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]})).toEqual([512,384]);
 await page.getByRole('button',{name:'プレビュー',exact:true}).click();expect(await page.locator('#preview-after').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]})).toEqual([800,600]);
});
