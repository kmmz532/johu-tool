const {test,expect}=require('@playwright/test');
const {open,imageFile}=require('./image-fixture.cjs');
test('PNGと重複名、設定変更、削除',async({page})=>{
 await open(page);const file=await imageFile(page,'same.png',32,24);await page.locator('#files').setInputFiles([file,file]);
 await page.locator('#format').selectOption('image/png');await page.locator('#target').fill('0');
 await expect(page.locator('#quality')).toBeDisabled();await page.locator('#run').click();
 await expect(page.locator('#result-status')).toContainText('成功 2 / 2枚');await expect(page.locator('#list')).toContainText('same-2.png');
 await page.locator('#edge').fill('16');await expect(page.locator('#zip')).toBeDisabled();await expect(page.locator('.thumb')).toHaveCount(0);
 await page.locator('#clear').click();await expect(page.locator('#count')).toHaveText('0枚');
});
