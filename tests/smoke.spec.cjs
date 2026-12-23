const {test,expect}=require('@playwright/test');
const {imageFile,open}=require('./image-fixture.cjs');
test('画像の追加・加工・個別保存',async({page})=>{
 await open(page); await page.locator('#files').setInputFiles(await imageFile(page));
 await page.locator('#run').click(); await expect(page.locator('#result-status')).toContainText('成功 1 / 1枚');
 const download=page.waitForEvent('download'); await page.getByRole('button',{name:'保存',exact:true}).click();
 expect((await download).suggestedFilename()).toBe('sample.webp');
});
test('スマホで横にはみ出さない',async({page})=>{
 for(const width of [320,360,393,430]){await page.setViewportSize({width,height:800});await open(page);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 expect((await page.locator('#run').boundingBox()).height).toBeGreaterThanOrEqual(44);}
});
