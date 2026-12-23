const {test,expect}=require('@playwright/test');
test.use({serviceWorkers:'block'});
const {open,imageFile}=require('./image-fixture.cjs');
const fs=require('node:fs/promises');
test('ZIP出力と名前の重複回避',async({page})=>{
 await open(page);const file=await imageFile(page,'same.png',32,24);await page.locator('#files').setInputFiles([file,file]);
 await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 2 / 2枚');
 const promise=page.waitForEvent('download',{timeout:25000});await page.locator('#zip').click();const download=await promise;
 expect(download.suggestedFilename()).toBe('rasterrelay.zip');const bytes=await fs.readFile(await download.path());
 expect(bytes.readUInt32LE(0)).toBe(0x04034b50);expect(bytes.includes(Buffer.from('same.webp'))).toBe(true);expect(bytes.includes(Buffer.from('same-2.webp'))).toBe(true);
});
test('ZIP依存障害でも個別保存できる',async({page})=>{
 await page.route('https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js',r=>r.abort());
 await open(page);await page.locator('#files').setInputFiles(await imageFile(page,'sample.png',32,24));await page.locator('#run').click();
 await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');await page.locator('#zip').click();
 await expect(page.locator('#notice')).toContainText('ZIP作成に失敗');await expect(page.getByRole('button',{name:'保存',exact:true})).toBeEnabled();
});

test('ヘルプを狭い画面で開閉し、重要な注意は表示する',async({page})=>{
 for(const width of [320,360,393,430,1280]){
  await page.setViewportSize({width,height:800});await open(page);
  for(const id of ['files','preset','format','edge','target','quality','shrink','privacy']){
   const button=page.locator('[popovertarget="help-'+id+'"]'),pop=page.locator('#help-'+id);
   await button.click();await expect(pop).toBeVisible();
   const bounds=await pop.boundingBox();expect(bounds.x).toBeGreaterThanOrEqual(0);expect(bounds.x+bounds.width).toBeLessThanOrEqual(width+1);
   await page.keyboard.press('Escape');await expect(pop).toBeHidden();
  }
  await page.locator('[popovertarget="help-target"]').click();await page.mouse.click(2,2);await expect(page.locator('#help-target')).toBeHidden();
  await page.locator('#format').selectOption('image/jpeg');await expect(page.locator('#format-warning')).toBeVisible();
  await page.locator('#format').selectOption('image/png');await expect(page.locator('#format-warning')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 }
});
test('キーボードでヘルプ、ホバーとフォーカスでツールチップ',async({page})=>{
 await open(page);const help=page.locator('[popovertarget="help-quality"]');await help.focus();await page.keyboard.press('Enter');
 await expect(page.locator('#help-quality')).toBeVisible();await page.keyboard.press('Escape');await expect(page.locator('#help-quality')).toBeHidden();
 await page.locator('#files').setInputFiles(await imageFile(page,'a.png',32,24));
 const clear=page.locator('#clear'),tip=page.locator('#tip-clear');await clear.hover();await expect(tip).toBeVisible();
 await tip.hover();await expect(tip).toBeVisible();await page.keyboard.press('Escape');await expect(tip).toBeHidden();
 await page.locator('h1').hover();await page.keyboard.press('Tab');await clear.focus();await expect(tip).toBeVisible();
 await page.keyboard.press('Escape');await expect(tip).toBeHidden();
});
test('タッチ操作でヘルプを開閉できる',async({browser})=>{
 const context=await browser.newContext({viewport:{width:393,height:800},isMobile:true,hasTouch:true});try{
 const page=await context.newPage();await open(page);
 await page.locator('[popovertarget="help-target"]').tap();await expect(page.locator('#help-target')).toBeVisible();
 await page.touchscreen.tap(2,2);await expect(page.locator('#help-target')).toBeHidden();
 }finally{await context.close();}
});

test('説明をヘルプに集約し、必要な警告・結果だけ表示する',async({page})=>{
 await open(page);
 await expect(page.locator('h1')).toHaveText('RasterRelay');
 await expect(page.locator('.results')).toBeHidden();
 await expect(page.locator('#data-warning')).toBeHidden();
 await expect(page.locator('#help-files')).toBeHidden();
 await expect(page.locator('#help-target')).toBeHidden();
 await expect(page.getByText('またはここにドロップ',{exact:true})).toHaveCount(0);
 await page.locator('[popovertarget="help-files"]').click();
 await expect(page.locator('#help-files')).toContainText('最大50枚');
 await page.keyboard.press('Escape');
 await page.locator('[popovertarget="help-target"]').click();
 await expect(page.locator('#help-target')).toContainText('0は無制限');
 await page.keyboard.press('Escape');
 await page.locator('#files').setInputFiles(await imageFile(page,'a.png',32,24));
 await expect(page.locator('#data-warning')).toBeVisible();
 await expect(page.locator('.results')).toBeHidden();
 await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
 await expect(page.locator('#metrics')).toBeVisible();
 await page.locator('#clear').click();await expect(page.locator('.results')).toBeHidden();
 await expect(page.locator('#data-warning')).toBeHidden();
});

test('加工前後を必要時だけプレビューする',async({page})=>{
 await open(page);await page.locator('#files').setInputFiles(await imageFile(page,'preview.png',32,24));
 await expect(page.locator('#preview-dialog')).toBeHidden();
 await page.getByRole('button',{name:'プレビュー',exact:true}).click();
 await expect(page.locator('#preview-dialog')).toBeVisible();
 await expect(page.locator('#preview-after-panel')).toBeHidden();
 await expect.poll(()=>page.locator('#preview-before').evaluate(img=>img.naturalWidth)).toBe(32);
 await page.keyboard.press('Escape');await expect(page.locator('#preview-dialog')).toBeHidden();
 await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
 await page.getByRole('button',{name:'プレビュー',exact:true}).click();
 await expect(page.locator('#preview-after-panel')).toBeVisible();
 await expect.poll(()=>page.locator('#preview-after').evaluate(img=>img.naturalWidth)).toBe(32);
 await page.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(page.locator('#preview-dialog')).toBeHidden();
});
test('GIFとBMP入力を変換する',async({page})=>{
 await open(page);
 const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');
 const bmp=Buffer.alloc(58);bmp.write('BM');bmp.writeUInt32LE(58,2);bmp.writeUInt32LE(54,10);bmp.writeUInt32LE(40,14);bmp.writeInt32LE(1,18);bmp.writeInt32LE(1,22);bmp.writeUInt16LE(1,26);bmp.writeUInt16LE(24,28);bmp.writeUInt32LE(4,34);bmp[56]=255;
 await page.locator('#files').setInputFiles([{name:'a.gif',mimeType:'image/gif',buffer:gif},{name:'b.bmp',mimeType:'image/bmp',buffer:bmp}]);
 await page.locator('#format').selectOption('image/png');await page.locator('#target').fill('0');await page.locator('#run').click();
 await expect(page.locator('#result-status')).toContainText('成功 2 / 2枚');
});
test('クリップボードから画像を追加する',async({page})=>{
 await open(page);await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=8;c.toBlob(blob=>{const data=new DataTransfer();data.items.add(new File([blob],'paste.png',{type:'image/png'}));document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));});});
 await expect(page.locator('#count')).toHaveText('1枚');
});

test('固定寸法・回転・連番と容量制約',async({page})=>{
 await open(page);await page.locator('#files').setInputFiles(await imageFile(page,'source.png',32,24));
 await page.locator('#advanced summary').click();await page.locator('#resize-mode').selectOption('contain');
 await page.locator('#width').fill('80');await page.locator('#height').fill('60');await page.locator('#rotation').selectOption('90');await page.locator('#flip').check();
 await page.locator('#naming').selectOption('sequence');await page.locator('#prefix').fill('product');await page.locator('#format').selectOption('image/png');await page.locator('#target').fill('0');
 await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
 const size=await page.locator('.thumb').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]});expect(size).toEqual([80,60]);
 await expect(page.locator('#list')).toContainText('product-001.png');
 await page.locator('#resize-mode').selectOption('long');await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
 const rotated=await page.locator('.thumb').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]});expect(rotated).toEqual([24,32]);
});
test('TIFF出力のシグネチャと再入力',async({page})=>{
 await open(page);await page.locator('#files').setInputFiles(await imageFile(page,'source.png',32,24));
 await page.locator('#format').selectOption('image/tiff');await page.locator('#target').fill('0');await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚',{timeout:25000});
 const p=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const download=await p;const bytes=await fs.readFile(await download.path());
 expect(download.suggestedFilename()).toBe('source.tiff');expect(['49492a00','4d4d002a']).toContain(bytes.subarray(0,4).toString('hex'));
 await page.locator('#clear').click();await page.locator('#files').setInputFiles({name:'source.tiff',mimeType:'image/tiff',buffer:bytes});
 await page.locator('#format').selectOption('image/png');await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
});
test('静止GIF出力のシグネチャ',async({page})=>{
 await open(page);await page.locator('#files').setInputFiles(await imageFile(page,'source.png',32,24));
 await page.locator('#format').selectOption('image/gif');await page.locator('#target').fill('0');await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚',{timeout:25000});
 const p=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const d=await p;expect(d.suggestedFilename()).toBe('source.gif');expect((await fs.readFile(await d.path())).subarray(0,6).toString()).toMatch(/^GIF8[79]a$/);
});

for(const [mime,ext] of [['image/bmp','bmp'],['image/x-icon','ico'],['image/avif','avif'],['image/apng','apng']]){
 test(ext.toUpperCase()+'の実ファイル出力・再入力',async({page})=>{
  test.setTimeout(120000);
  await open(page);await page.locator('#files').setInputFiles(await imageFile(page,'source.png',32,24));
  await page.locator('#format').selectOption(mime);await page.locator('#target').fill('0');await page.locator('#run').click();
  await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚',{timeout:100000});
  const p=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const d=await p;const bytes=await fs.readFile(await d.path());
  expect(d.suggestedFilename()).toBe('source.'+ext);
  if(ext==='bmp')expect(bytes.subarray(0,2).toString()).toBe('BM');
  if(ext==='ico'){expect(bytes.subarray(0,6).toString('hex')).toBe('000001000100');expect(bytes.readUInt32LE(18)).toBe(22);}
  if(ext==='avif'){expect(bytes.subarray(4,8).toString()).toBe('ftyp');expect(bytes.subarray(8,40).includes(Buffer.from('avif'))).toBe(true);}
  if(ext==='apng'){
   expect(bytes.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');
   let offset=8,frames=0;const chunks=[];
   while(offset+12<=bytes.length){const len=bytes.readUInt32BE(offset),name=bytes.subarray(offset+4,offset+8).toString();chunks.push(name);if(name==='acTL')frames=bytes.readUInt32BE(offset+8);offset+=12+len;}
   expect(frames).toBe(1);expect(chunks.indexOf('acTL')).toBeGreaterThan(0);expect(chunks.indexOf('fcTL')).toBeLessThan(chunks.indexOf('IDAT'));expect(chunks).toContain('IEND');
  }
  await page.locator('#clear').click();await page.locator('#files').setInputFiles({name:'source.'+ext,mimeType:mime,buffer:bytes});
  await page.locator('#format').selectOption('image/png');await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
  const dims=await page.locator('.thumb').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight];});expect(dims).toEqual([32,24]);
 });
}
test('ICOの長辺上限は256px',async({page})=>{
 await open(page);await page.locator('#files').setInputFiles(await imageFile(page,'icon.png',512,256));
 await page.locator('#format').selectOption('image/x-icon');await page.locator('#target').fill('0');await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
 const p=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const d=await p;const bytes=await fs.readFile(await d.path());expect(bytes[6]).toBe(0);expect(bytes[7]).toBe(128);
});

test('専用変換ページの生成物・リンク・初期値',async({page})=>{
 const {execFileSync}=require('node:child_process');
 const output=require('node:fs').existsSync('_site/index.html')?['--output','_site']:[];
 execFileSync(process.execPath,['scripts/generate-converters.cjs',...output,'--check'],{cwd:process.cwd()});
 const config=require('../scripts/converter-pages.json');
 const routes=require('../scripts/generate-converters.cjs').routesFor(config);
 const count=Object.keys(config.formats).length;
 expect(routes).toHaveLength(count*(count-1));test.setTimeout(180000);
 await open(page);await page.getByRole('link',{name:'すべての変換ツール',exact:true}).click();
 await expect(page.locator('h1')).toHaveText('変換ツール');
 await expect(page.locator('.catalog-grid a')).toHaveCount(routes.length);
 await expect(page.locator('.breadcrumbs [aria-current=page]')).toHaveText('変換ツール');
 for(const route of routes){
  const slug=route.from+'-to-'+route.to;
  await expect(page.locator('.catalog-grid a[href="./'+slug+'/"]')).toHaveCount(1);
 }
 for(const route of routes){
  const slug=route.from+'-to-'+route.to,src=config.formats[route.from],dst=config.formats[route.to];
  await page.goto('http://127.0.0.1:8765/convert/'+slug+'/');
  await expect(page.locator('#workspace')).toBeVisible();
  await expect(page.locator('h1')).toHaveText(src.label+' to '+dst.label);
  await expect(page.locator('body')).toHaveAttribute('data-output-mime',dst.mime);
  await expect(page.locator('#format,#preset,#target,#resize-mode,#rotation,#flip,#naming,#shrink')).toHaveCount(0);
  await expect(page.locator('#edge')).toBeHidden();
  await expect(page.locator('#run')).toBeVisible();
  await expect(page.locator('#advanced')).not.toHaveAttribute('open','');
  await page.locator('#advanced summary').click();
  await expect(page.locator('#edge')).toHaveValue(String(route.edge));
  if(['jpg','webp','avif'].includes(route.to))await expect(page.locator('#quality')).toBeVisible();
  else await expect(page.locator('#quality')).toHaveCount(0);
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href',config.base+'convert/'+slug+'/');
  await expect(page.locator('.breadcrumbs [aria-current=page]')).toHaveText(src.label+' to '+dst.label);
  await expect(page.locator('.breadcrumbs a[href="../"]')).toHaveText('変換ツール');
 }
});
test('PNG to ICOページで実際に変換できる',async({page})=>{
 await page.goto('http://127.0.0.1:8765/convert/png-to-ico/');
 await expect(page.locator('#workspace')).toBeVisible();
 await expect(page.locator('#edge')).toBeHidden();
 await page.locator('#advanced summary').click();
 await expect(page.locator('#edge')).toHaveValue('256');
 await page.locator('#advanced summary').click();
 const input=await imageFile(page,'sample.png',32,24);
 await page.locator('#files').setInputFiles({...input,name:'wrong.jpg',mimeType:'image/jpeg'});
 await expect(page.locator('#count')).toHaveText('0枚');
 await expect(page.locator('#notice')).toContainText('入力形式と異なります');
 await page.locator('#files').setInputFiles(input);await page.locator('#run').click();
 await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
 const p=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const d=await p;
 expect(d.suggestedFilename()).toBe('sample.ico');expect((await fs.readFile(await d.path())).subarray(0,6).toString('hex')).toBe('000001000100');
});

 test('専用ツールの操作領域と変更可能なオプション',async({page})=>{
  await page.setViewportSize({width:320,height:800});
  await page.goto('http://127.0.0.1:8765/convert/png-to-jpg/');
  await expect(page.locator('#workspace')).toBeVisible();
  await expect(page.locator('#format,#preset,#target')).toHaveCount(0);
  await expect(page.locator('#quality')).toBeHidden();
  await expect(page.locator('#run')).toBeVisible();
  await expect(page.locator('#clear')).toBeHidden();
  await page.locator('#advanced summary').click();
  await expect(page.locator('#quality')).toBeVisible();
  await page.locator('#edge').fill('16');
  const input=await imageFile(page,'sample.png',32,24);
  await page.locator('#files').setInputFiles(input);
  await page.locator('#run').click();
  await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
  await expect(page.locator('#zip')).toBeHidden();
  await expect(page.locator('.thumb')).toHaveCount(1);
  expect(await page.locator('.thumb').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight];})).toEqual([16,12]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await open(page);
  await page.locator('#format').selectOption('image/png');
  await expect(page.locator('#quality-field')).toBeHidden();
  await page.locator('#format').selectOption('image/jpeg');
  await expect(page.locator('#quality-field')).toBeVisible();
 });

test('トップの倍率・背景・設定保存と復元',async({page})=>{
 await open(page);await page.locator('#advanced summary').click();await page.locator('#resize-mode').selectOption('percent');await page.locator('#percent').fill('200');await page.locator('#flip-y').check();await page.locator('#background-mode').selectOption('color');await page.locator('#background').fill('#ff0000');await page.locator('#format').selectOption('image/png');await page.locator('#target').fill('0');
 await page.locator('#save-settings').click();await page.locator('#reset-settings').click();await page.locator('#load-settings').click();await expect(page.locator('#percent')).toHaveValue('200');await expect(page.locator('#flip-y')).toBeChecked();
 await page.locator('#files').setInputFiles(await imageFile(page,'sample.png',32,24));await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');expect(await page.locator('.thumb').evaluate(async i=>{await i.decode();return [i.naturalWidth,i.naturalHeight]})).toEqual([64,48]);
});
test('GIF作成からPNG分解・ZIP保存まで',async({page})=>{
 test.setTimeout(120000);await page.goto('http://127.0.0.1:8765/gif-maker/');
 const a=await imageFile(page,'a.png',32,24),b=await imageFile(page,'b.png',24,32);
 await page.locator('#gif-files').setInputFiles([a,b]);await page.locator('#gif-delay').fill('100');await page.locator('#gif-run').click();
 await expect(page.locator('#gif-results')).toBeVisible({timeout:30000});
 let p=page.waitForEvent('download');await page.locator('#gif-save').click();const d=await p,bytes=await fs.readFile(await d.path());expect(bytes.subarray(0,6).toString()).toMatch(/^GIF8[79]a$/);
 await page.goto('http://127.0.0.1:8765/gif-splitter/');await page.locator('#gif-files').setInputFiles({name:'animation.gif',mimeType:'image/gif',buffer:bytes});await page.locator('#gif-run').click();
 await expect(page.locator('#gif-results')).toBeVisible({timeout:30000});await expect(page.locator('#gif-frames figure')).toHaveCount(2);
 const dims=await page.locator('#gif-frames img').first().evaluate(async i=>{await i.decode();return [i.naturalWidth,i.naturalHeight]});expect(dims).toEqual([32,24]);
 p=page.waitForEvent('download');await page.locator('#gif-save').click();const zip=await p,archive=await fs.readFile(await zip.path());expect(archive.readUInt32LE(0)).toBe(0x04034b50);expect(archive.includes(Buffer.from('frame-001.png'))).toBe(true);expect(archive.includes(Buffer.from('frame-002.png'))).toBe(true);
});

test('GIF分解の全出力形式と命名・抽出・縮小',async({page})=>{
 test.setTimeout(180000);await page.goto('http://127.0.0.1:8765/gif-maker/');
 const a=await imageFile(page,'a.png',32,24),b=await imageFile(page,'b.png',32,24);
 await page.locator('#gif-files').setInputFiles([a,b]);await page.locator('#gif-run').click();await expect(page.locator('#gif-results')).toBeVisible({timeout:30000});
 const p=page.waitForEvent('download');await page.locator('#gif-save').click();const bytes=await fs.readFile(await (await p).path());
 await page.goto('http://127.0.0.1:8765/gif-splitter/');await expect(page.locator('h1')).toHaveText('GIF分解');
 await page.locator('#gif-files').setInputFiles({name:'animation.gif',mimeType:'image/gif',buffer:bytes});
 await expect(page.locator('#split-format option')).toHaveCount(9);
 await expect(page.locator('#split-quality-field')).toBeHidden();
 await page.locator('#split-options summary').click();await page.locator('#split-first').fill('2');await page.locator('#split-last').fill('2');await page.locator('#split-prefix').fill('shot');await page.locator('#split-start').fill('0');await page.locator('#split-digits').fill('4');await page.locator('#split-edge').fill('16');
 const formats=[['image/png','png','89504e47'],['image/jpeg','jpg','ffd8'],['image/webp','webp','52494646'],['image/bmp','bmp','424d'],['image/x-icon','ico','00000100'],['image/avif','avif',null],['image/tiff','tiff',null],['image/gif','gif','47494638'],['image/apng','apng','89504e47']];
 for(const [mime,ext,magic] of formats){
  await page.locator('#split-format').selectOption(mime);
  if(['image/jpeg','image/webp','image/avif'].includes(mime))await expect(page.locator('#split-quality-field')).toBeVisible();else await expect(page.locator('#split-quality-field')).toBeHidden();
  if(['image/jpeg','image/bmp','image/gif'].includes(mime))await expect(page.locator('#split-background-field')).toBeVisible();else await expect(page.locator('#split-background-field')).toBeHidden();
  await page.locator('#gif-run').click();await expect(page.locator('#gif-results')).toBeVisible({timeout:40000});await expect(page.locator('#gif-frames figure')).toHaveCount(1);
  await expect(page.locator('#gif-frames figcaption')).toContainText('shot-0000.'+ext);
  const dl=page.waitForEvent('download');await page.locator('#gif-frames button').click();const d=await dl,buf=await fs.readFile(await d.path());expect(d.suggestedFilename()).toBe('shot-0000.'+ext);if(magic)expect(buf.toString('hex').startsWith(magic)).toBe(true);
  if(ext==='avif')expect(buf.toString('ascii',4,8)).toBe('ftyp');
  if(ext==='tiff')expect(['49492a00','4d4d002a']).toContain(buf.toString('hex',0,4));
  if(ext==='apng')expect(buf.includes(Buffer.from('acTL'))).toBe(true);
  const dims=await page.locator('#gif-frames img').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]});expect(dims).toEqual([16,12]);
 }
});

test('ヘルプチップのマウスホバー・本文への移動・クリック固定・Escape',async({page})=>{
 await open(page);
 const chip=page.locator('[popovertarget="help-privacy"]'),panel=page.locator('#help-privacy');
 await chip.hover();await expect(panel).toBeVisible();
 await panel.hover();await expect(panel).toBeVisible();await page.waitForTimeout(250);await expect(panel).toBeVisible();
 await page.mouse.move(2,2);await expect(panel).toBeHidden();
 await chip.hover();await expect(panel).toBeVisible();await chip.click();await page.mouse.move(2,2);await page.waitForTimeout(250);await expect(panel).toBeVisible();
 await page.keyboard.press('Escape');await expect(panel).toBeHidden();
});


test('GIF差分フレームの透過・disposal 2/3と途中抽出',async({page})=>{
 // 3x1 logical screen, global palette: black (transparent), red, green, blue.
 // Each image uses clear codes between pixels so LZW codes stay three bits wide.
 const bytes=[71,73,70,56,57,97,3,0,1,0,0x81,0,0,0,0,0,255,0,0,0,255,0,0,0,255];
 function frame(left,pixels,disposal){
  const codes=pixels.flatMap(pixel=>[4,pixel]);codes.push(5);
  let bits=0,count=0;const data=[];
  for(const code of codes){bits|=code<<count;count+=3;if(count>=8){data.push(bits&255);bits>>=8;count-=8;}}
  if(count)data.push(bits&255);
  bytes.push(0x21,0xf9,4,(disposal<<2)|1,10,0,0,0,
   0x2c,left,0,0,0,pixels.length,0,1,0,0,2,data.length,...data,0);
 }
 frame(0,[1,1,1],1);
 frame(0,[2,0],3);
 frame(1,[3],2);
 frame(2,[2],1);
 bytes.push(0x3b);
 await page.goto('http://127.0.0.1:8765/gif-splitter/');
 await page.locator('#gif-files').setInputFiles({name:'disposal.gif',mimeType:'image/gif',buffer:Buffer.from(bytes)});
 await page.locator('#split-options summary').click();
 await page.locator('#split-first').fill('2');
 await page.locator('#split-last').fill('4');
 await page.locator('#gif-run').click();
 await expect(page.locator('#gif-results')).toBeVisible({timeout:30000});
 const images=page.locator('#gif-frames img');await expect(images).toHaveCount(3);
 const actual=await images.evaluateAll(async imgs=>Promise.all(imgs.map(async img=>{
  await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
  const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
  return Array.from(ctx.getImageData(0,0,c.width,c.height).data);
 })));
 const red=[255,0,0,255],green=[0,255,0,255],blue=[0,0,255,255],clear=[0,0,0,0];
 expect(actual).toEqual([[...green,...red,...red],[...red,...blue,...red],[...red,...clear,...green]]);
});

test('GIF作成の並べ替えと削除後のフォーカス',async({page})=>{
 await page.goto('http://127.0.0.1:8765/gif-maker/');
 const input=page.locator('#gif-files'),list=page.locator('#gif-list');
 await input.setInputFiles([await imageFile(page,'a.png',16,16),await imageFile(page,'b.png',16,16)]);
 await expect(list.locator('li')).toHaveCount(2);
 await list.getByRole('button',{name:'下へ：1. a.png',exact:true}).click();
 await expect(list.locator('li').first()).toContainText('b.png');
 await expect(list.getByRole('button',{name:'上へ：2. a.png',exact:true})).toBeFocused();
 await list.getByRole('button',{name:'削除：2. a.png',exact:true}).click();
 await expect(list.getByRole('button',{name:'削除：1. b.png',exact:true})).toBeFocused();
 await expect(page.locator('#gif-run')).toBeDisabled();
 await list.getByRole('button',{name:'削除：1. b.png',exact:true}).click();
 await expect(list.locator('li')).toHaveCount(0);
 await expect(input).toBeFocused();
});
