const {expect}=require('@playwright/test');
async function open(page){await page.goto('http://127.0.0.1:8765/');await expect(page.locator('#workspace')).toBeVisible();}
async function imageFile(page,name='sample.png',width=640,height=480){
 const bytes=await page.evaluate(({width,height})=>{const c=document.createElement('canvas');c.width=width;c.height=height;const ctx=c.getContext('2d'),p=ctx.createImageData(width,height);let state=123456;for(let i=0;i<p.data.length;i+=4){state=(Math.imul(state,1664525)+1013904223)>>>0;p.data[i]=state>>>24;p.data[i+1]=state>>>16;p.data[i+2]=state>>>8;p.data[i+3]=255;}ctx.putImageData(p,0,0);return c.toDataURL('image/png').split(',')[1];},{width,height});
 return {name,mimeType:'image/png',buffer:Buffer.from(bytes,'base64')};
}
module.exports={imageFile,open};
