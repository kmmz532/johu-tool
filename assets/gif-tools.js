import './help.js?v=15765b0b';
import {accepts,decodeSource,limits,encode,qualitySupported,outputName,scaledPreview} from './image.js?v=15765b0b';
import {releaseAvifWorker} from './codecs.js?v=15765b0b';
const $=id=>document.getElementById(id);
const split=document.body.dataset.mode==='split';
const files=[],outputs=[];
let busy=false,previewUrl=null,controller=null;
const opaqueFormats=new Set(['image/jpeg','image/bmp','image/gif']);
const settingIds=['gif-delay','gif-edge','gif-loop','gif-background','split-format','split-quality','split-prefix','split-start','split-digits','split-edge','split-first','split-last','split-background'];
const status=message=>$('gif-status').textContent=message;
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const png=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error('PNG生成に失敗しました')),'image/png'));
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
function save(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function resetOutput(){
 for(const o of outputs)if(o.url)URL.revokeObjectURL(o.url);
 outputs.length=0;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;
 $('gif-preview').removeAttribute('src');$('gif-preview').hidden=true;$('gif-frames').replaceChildren();$('gif-results').hidden=true;
}
function button(label,fn,disabled){const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=disabled;b.addEventListener('click',fn);return b;}
function valid(){const ids=split?['split-prefix','split-start','split-digits','split-edge','split-first','split-last']:['gif-delay','gif-edge'];return (split?files.length===1&&$('split-first').valueAsNumber<=$('split-last').valueAsNumber:files.length>=2)&&ids.every(id=>$(id).validity.valid&&$(id).value.trim()!=='');}
function render(){
 $('gif-run').disabled=busy||!valid();$('gif-clear').disabled=busy||!files.length;$('gif-files').disabled=busy;$('gif-save').disabled=busy;
 for(const id of settingIds)if($(id))$(id).disabled=busy;
 $('gif-cancel').hidden=!controller;$('gif-cancel').disabled=Boolean(controller?.signal.aborted);
 if(split){const format=$('split-format').value; $('split-quality-field').hidden=!qualitySupported(format);$('split-quality-value').textContent=$('split-quality').value+'%';$('split-warning').hidden=$('split-background-field').hidden=!opaqueFormats.has(format);$('split-edge').max=format==='image/x-icon'?'256':'8192';}
 for(const b of $('gif-frames').querySelectorAll('button'))b.disabled=busy;
 $('gif-list').replaceChildren(...files.map((file,i)=>{
  const li=document.createElement('li'),name=document.createElement('span'),actions=document.createElement('div');name.className='file-name';name.textContent=(split?'':(i+1)+'. ')+file.name;actions.className='file-buttons';
  function focusAction(row,action){
   const buttons=$('gif-list').children[row]?.querySelectorAll('button');
   const target=buttons?.[action];
   if(target&&!target.disabled)target.focus();
   else (Array.from(buttons||[]).find(b=>!b.disabled)||$('gif-files')).focus();
  }
  function move(j,action){[files[i],files[j]]=[files[j],files[i]];resetOutput();render();focusAction(j,action);}
  function fileButton(label,fn,disabled){const b=button(label,fn,disabled);b.setAttribute('aria-label',label+'：'+(i+1)+'. '+file.name);return b;}
  if(!split){actions.append(fileButton('上へ',()=>move(i-1,0),busy||i===0),fileButton('下へ',()=>move(i+1,1),busy||i===files.length-1));}
  actions.append(fileButton('削除',()=>{files.splice(i,1);resetOutput();render();focusAction(Math.min(i,files.length-1),split?0:2);},busy));li.append(name,actions);return li;
 }));
}
function add(list){
 if(busy)return;resetOutput();if(split)files.length=0;let rejected=0;
 for(const f of list){
  const ok=split?accepts(f)&&(f.type==='image/gif'||/\.gif$/i.test(f.name)):accepts(f)&&f.type!=='image/gif'&&!/\.gif$/i.test(f.name);
  if(!ok||files.length>=(split?1:50)||files.reduce((n,x)=>n+x.size,0)+f.size>limits.totalBytes){rejected++;continue;}files.push(f);
 }
 status(rejected?rejected+'件を追加できませんでした。':'');render();
}
$('gif-files').addEventListener('change',e=>{add(e.target.files);e.target.value='';});
for(const event of ['dragover','dragenter'])$('gif-drop').addEventListener(event,e=>{e.preventDefault();if(!busy)$('gif-drop').classList.add('dragging');});
for(const event of ['drop','dragleave'])$('gif-drop').addEventListener(event,e=>{e.preventDefault();$('gif-drop').classList.remove('dragging');if(event==='drop')add(e.dataTransfer.files);});
$('gif-clear').addEventListener('click',()=>{files.length=0;resetOutput();status('');render();});
for(const id of settingIds)$(id)?.addEventListener('input',()=>{if(id==='split-format'){const edge=$('split-edge');edge.value=Math.min(edge.valueAsNumber||8192,$('split-format').value==='image/x-icon'?256:8192);}resetOutput();status('');render();});
$('gif-cancel').addEventListener('click',()=>{controller?.abort();render();});
document.addEventListener('paste',e=>{if(!busy&&!e.target.matches?.('input,textarea,[contenteditable]')&&e.clipboardData?.files.length){e.preventDefault();add(e.clipboardData.files);}});
async function make(signal){
 const {GIFEncoder,quantize,applyPalette}=await import('https://cdn.jsdelivr.net/npm/gifenc@1.0.3/+esm');
 const edge=$('gif-edge').valueAsNumber,delay=$('gif-delay').valueAsNumber,repeat=Number($('gif-loop').value);
 const gif=GIFEncoder();let c;
 try{
  for(let i=0;i<files.length;i++){
   status((i+1)+' / '+files.length+' フレーム');await tick();signal.throwIfAborted();
   const img=await decodeSource(files[i]);
   try{
    signal.throwIfAborted();
    if(img.width*img.height>limits.pixels)throw new Error('入力画像の解像度が大きすぎます');
    if(!c){const scale=Math.min(1,edge/Math.max(img.width,img.height));c=canvas(Math.max(1,Math.round(img.width*scale)),Math.max(1,Math.round(img.height*scale)));if(c.width*c.height*files.length>60_000_000)throw new Error('フレームの合計画素数が上限を超えます');}
    const ctx=c.getContext('2d',{willReadFrequently:true}),scale=Math.min(c.width/img.width,c.height/img.height,1),w=img.width*scale,h=img.height*scale;
    ctx.fillStyle=$('gif-background').value;ctx.fillRect(0,0,c.width,c.height);ctx.imageSmoothingQuality='high';ctx.drawImage(img,(c.width-w)/2,(c.height-h)/2,w,h);
    const rgba=ctx.getImageData(0,0,c.width,c.height).data,palette=quantize(rgba,256);gif.writeFrame(applyPalette(rgba,palette),c.width,c.height,{palette,delay,repeat});
    if(gif.bytesView().byteLength>limits.totalBytes)throw new Error('出力容量が上限を超えます');
   }finally{img.close();}
  }
  signal.throwIfAborted();gif.finish();const blob=new Blob([gif.bytes()],{type:'image/gif'});outputs.push({blob,name:'animation.gif'});previewUrl=URL.createObjectURL(blob);$('gif-preview').src=previewUrl;$('gif-preview').hidden=false;
 }finally{if(c)c.width=c.height=1;}
}
async function separate(signal){
 const {parseGIF,decompressFrame}=await import('https://cdn.jsdelivr.net/npm/gifuct-js@2.1.2/+esm');
 signal.throwIfAborted();
 const buffer=await files[0].arrayBuffer();
 signal.throwIfAborted();
 const parsed=parseGIF(buffer);
 if(parsed.header?.signature!=='GIF')throw new Error('GIFファイルではありません');
 const {width:w,height:h}=parsed.lsd,frames=parsed.frames.filter(f=>f.image);
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>4_000_000||!frames.length||frames.length>120||w*h*frames.length>60_000_000)throw new Error('GIFの寸法またはフレーム数が上限を超えます');
 for(const f of frames){const d=f.image.descriptor;if(d.width<1||d.height<1||d.left+d.width>w||d.top+d.height>h)throw new Error('フレームの寸法が不正です');}
 const first=$('split-first').valueAsNumber,last=Math.min(frames.length,$('split-last').valueAsNumber);
 if(first>frames.length)throw new Error('抽出開始フレームがGIFの枚数を超えています');
 const format=$('split-format').value,quality=$('split-quality').valueAsNumber/100,edge=Math.min($('split-edge').valueAsNumber,format==='image/x-icon'?256:8192);
 const scale=Math.min(1,edge/Math.max(w,h)),ow=Math.max(1,Math.round(w*scale)),oh=Math.max(1,Math.round(h*scale));
 const c=canvas(w,h),patch=canvas(1,1),exportCanvas=canvas(ow,oh),ctx=c.getContext('2d',{willReadFrequently:true}),out=exportCanvas.getContext('2d'),used=new Set();
 const color=parsed.gct?.[parsed.lsd.backgroundColorIndex];
 function clear(x,y,width,height,transparent){ctx.clearRect(x,y,width,height);if(!transparent&&color){ctx.fillStyle='rgb('+color.join(',')+')';ctx.fillRect(x,y,width,height);}}
 clear(0,0,w,h,Boolean(frames[0].gce?.extras?.transparentColorGiven));
 let total=0;
 try{
  for(let i=0;i<last;i++){
   status((i+1)+' / '+last+' フレーム');await tick();signal.throwIfAborted();
   const f=decompressFrame(frames[i],parsed.gct,true),d=f.dims;
   const prior=f.disposalType===3?ctx.getImageData(0,0,w,h):null;
   patch.width=d.width;patch.height=d.height;patch.getContext('2d').putImageData(new ImageData(f.patch,d.width,d.height),0,0);
   ctx.drawImage(patch,d.left,d.top);
   if(i+1>=first){
    out.clearRect(0,0,ow,oh);
    if(opaqueFormats.has(format)){out.fillStyle=$('split-background').value;out.fillRect(0,0,ow,oh);}
    out.imageSmoothingQuality='high';out.drawImage(c,0,0,ow,oh);
    const blob=await encode(exportCanvas,format,quality,signal);signal.throwIfAborted();
    if(!blob||!blob.size||blob.type!==format)throw new Error('指定形式で出力できません');
    total+=blob.size;if(total>limits.totalBytes)throw new Error('出力容量が上限を超えます');
    const name=outputName('',format,used,$('split-prefix').value,$('split-start').valueAsNumber+outputs.length,$('split-digits').valueAsNumber);
    const preview= format==='image/tiff'||Math.max(ow,oh)>512?await scaledPreview(exportCanvas,512):blob;
    signal.throwIfAborted();
    const url=URL.createObjectURL(preview);outputs.push({blob,name,url,delay:f.delay});
   }
   if(f.disposalType===2)clear(d.left,d.top,d.width,d.height,f.transparentIndex!==undefined);
   else if(prior)ctx.putImageData(prior,0,0);
  }
  signal.throwIfAborted();
  for(const o of outputs){const figure=document.createElement('figure'),img=document.createElement('img'),caption=document.createElement('figcaption');img.src=o.url;img.alt=o.name;img.loading='lazy';img.decoding='async';caption.textContent=o.name+' · '+o.delay+' ms';figure.append(img,caption,button('保存',()=>save(o.blob,o.name),false));$('gif-frames').append(figure);}
 }finally{releaseAvifWorker();c.width=c.height=patch.width=patch.height=exportCanvas.width=exportCanvas.height=1;}
}
$('gif-run').addEventListener('click',async()=>{if(busy||!valid())return;resetOutput();busy=true;controller=new AbortController();render();try{if(split)await separate(controller.signal);else await make(controller.signal);$('gif-results').hidden=false;status(split?outputs.length+'フレームを分解しました。':files.length+'フレームのGIFを作成しました。');}catch(e){resetOutput();status(controller.signal.aborted?'処理を中止しました。':e.message||'処理に失敗しました');}finally{controller=null;busy=false;render();}});
$('gif-save').addEventListener('click',async()=>{if(busy||!outputs.length)return;if(!split){save(outputs[0].blob,outputs[0].name);return;}busy=true;render();try{const {zipSync}=await import('https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js'),entries=Object.create(null);for(const o of outputs)entries[o.name]=new Uint8Array(await o.blob.arrayBuffer());save(new Blob([zipSync(entries,{level:0})],{type:'application/zip'}),'gif-frames.zip');}catch{status('ZIP作成に失敗しました。個別保存を利用してください。');}finally{busy=false;render();}});
render();
