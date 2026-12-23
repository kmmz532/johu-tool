const {test,expect}=require('@playwright/test');
const {open,imageFile}=require('./image-fixture.cjs');
test('寸法・JPEG形式・容量上限を守る',async({page})=>{
 await open(page);await page.locator('#files').setInputFiles(await imageFile(page));
 await page.locator('#format').selectOption('image/jpeg');await page.locator('#edge').fill('320');await page.locator('#target').fill('20');
 await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
 const data=await page.locator('.thumb').evaluate(async img=>{await img.decode();return {width:img.naturalWidth,height:img.naturalHeight};}); const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const download=await downloading;const bytes=await require('node:fs/promises').readFile(await download.path());
 expect(data.width).toBeLessThanOrEqual(320);expect(data.width/data.height).toBeCloseTo(4/3,1);expect(download.suggestedFilename()).toBe('sample.jpg');expect(bytes[0]).toBe(255);expect(bytes[1]).toBe(216);expect(bytes.length).toBeLessThanOrEqual(20000);
});
test('PNGで解像度維持時に容量超過を失敗扱い',async({page})=>{
 await open(page);await page.locator('#files').setInputFiles(await imageFile(page));
 await page.locator('#format').selectOption('image/png');await page.locator('#target').fill('1');await page.locator('#shrink').uncheck();
 await page.locator('#run').click();await expect(page.locator('#result-status')).toContainText('失敗 1枚');await expect(page.locator('#zip')).toBeDisabled();
});

test('固定寸法では追加縮小を許可しても容量超過を失敗扱い',async({page})=>{
 await open(page);
 await page.locator('#shrink').check();
 await page.locator('#advanced summary').click();
 await page.locator('#resize-mode').selectOption('contain');
 await page.locator('#width').fill('320');await page.locator('#height').fill('240');
 await page.locator('#format').selectOption('image/png');await page.locator('#target').fill('1');
 await page.locator('#files').setInputFiles(await imageFile(page,'fixed.png',320,240));
 await page.locator('#run').click();
 await expect(page.locator('#result-status')).toContainText('失敗 1枚');
 await expect(page.locator('#zip')).toBeDisabled();
 await expect(page.getByRole('button',{name:'保存',exact:true})).toHaveCount(0);
 await page.locator('#target').fill('0');await page.locator('#run').click();
 await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
 expect(await page.locator('.thumb').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight];})).toEqual([320,240]);
});
