import {isTiff,decodeTiff,encodeExtra,releaseAvifWorker} from './codecs.js?v=15765b0b';
const nativeOutputs = new Set(['image/jpeg','image/png','image/webp']);
const supported = new Set([...nativeOutputs,'image/tiff','image/gif','image/bmp','image/x-icon','image/avif','image/apng']);
export const qualitySupported = type => type==='image/jpeg'||type==='image/webp'||type==='image/avif';
const inputs = new Set([...supported, 'image/bmp', 'image/x-ms-bmp', 'image/gif', 'image/x-icon', 'image/vnd.microsoft.icon', 'image/avif', 'image/apng','image/x-tiff']);
const extensions = /\.(?:jpe?g|jfif|png|webp|bmp|gif|ico|avif|apng|tiff?)$/i;
export const limits = { count: 50, fileBytes: 20_000_000, totalBytes: 100_000_000, pixels: 40_000_000 };
export const accepts = file => (inputs.has(file.type) || ((!file.type || file.type === 'application/octet-stream') && extensions.test(file.name))) && file.size > 0 && file.size <= limits.fileBytes;
export function settingsValid({format, edge, target, quality, mode='long', width=1024, height=1024, rotation=0,percent=100,background=null}) {
  return supported.has(format) && Number.isInteger(edge) && edge >= 1 && edge <= 8192 &&
    Number.isInteger(target) && target >= 0 && target <= 20000 &&
    Number.isFinite(quality) && quality >= .1 && quality <= 1 && ['long','contain','cover','stretch','original','percent'].includes(mode) && [0,90,180,270].includes(rotation) && (background===null||/^#[0-9a-f]{6}$/i.test(background)) && (mode!=='percent'||(Number.isInteger(percent)&&percent>=1&&percent<=400)) && (!['contain','cover','stretch'].includes(mode)||(Number.isInteger(width)&&Number.isInteger(height)&&width>=1&&height>=1&&width<=8192&&height<=8192&&width*height<=limits.pixels));
}
export function encode(canvas,type,quality,signal) {
  if(!nativeOutputs.has(type))return encodeExtra(canvas,type,quality,signal);
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (!blob || !blob.size || blob.type !== type) reject(new Error('指定形式で出力できません'));
    else resolve(blob);
  }, type, quality));
}
export async function decodeSource(file) {
  if (isTiff(file)) return decodeTiff(file, Math.min(limits.pixels,8_000_000));
  return createImageBitmap(file,{imageOrientation:'from-image'}).catch(()=>{throw new Error('このブラウザでは画像を読み込めません（未対応形式または破損）');});
}
export async function scaledPreview(source,maxEdge=512){
 const scale=Math.min(1,maxEdge/Math.max(source.width,source.height));
 if(scale===1)return encode(source,'image/png');
 const c=document.createElement('canvas');c.width=Math.max(1,Math.round(source.width*scale));c.height=Math.max(1,Math.round(source.height*scale));
 try{const ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(source,0,0,c.width,c.height);return await encode(c,'image/png');}finally{c.width=c.height=1;}
}
export async function processImage(file, options, signal) {
  if (!accepts(file) || !settingsValid(options)) throw new Error('画像または加工設定が不正です');
  signal?.throwIfAborted();
  const image = await decodeSource(file);
  const canvas = document.createElement('canvas');
  try {
    if (!image.width || !image.height || image.width * image.height > limits.pixels)
      throw new Error('画像の解像度が大きすぎます（最大4000万画素）');
    const {format, edge, target, quality, shrink, mode='long', rotation=0, flip=false, flipY=false, percent=100, background=null} = options;
    const cap = target * 1000;
    const rotated = rotation===90||rotation===270;
    const iw=rotated?image.height:image.width, ih=rotated?image.width:image.height;
    const scale = Math.min(1, (format==='image/x-icon'?Math.min(edge,256):edge) / Math.max(iw,ih));
    const sizeFactor=mode==='long'?scale:mode==='original'?1:mode==='percent'?percent/100:null;
    let width=sizeFactor!==null?Math.max(1,Math.round(iw*sizeFactor)):options.width;
    let height=sizeFactor!==null?Math.max(1,Math.round(ih*sizeFactor)):options.height;
    if(width>8192||height>8192||width*height>limits.pixels)throw new Error('出力寸法が上限を超えています（長辺8192px・4000万画素）');
    if(!nativeOutputs.has(format)&&width*height>8_000_000)throw new Error('追加形式の出力は最大800万画素です');
    if(format==='image/x-icon'&&(width>256||height>256))throw new Error('ICOは幅・高さ256px以下です');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvasを利用できません');
    const render = () => {
      signal?.throwIfAborted();
      canvas.width = width; canvas.height = height;
      context.imageSmoothingQuality = 'high';
      if(background||['image/jpeg','image/gif','image/bmp'].includes(format)){context.fillStyle=background||'#fff';context.fillRect(0,0,width,height);}
      const factor=mode==='cover'?Math.max(width/iw,height/ih):mode==='contain'||mode==='long'?Math.min(1,width/iw,height/ih):Math.min(width/iw,height/ih);
      context.translate(width/2,height/2);
      context.scale(flip?-1:1,flipY?-1:1);
      context.rotate(rotation*Math.PI/180);
      const dw=mode==='stretch'?(rotated?height:width):image.width*factor,dh=mode==='stretch'?(rotated?width:height):image.height*factor;
      context.drawImage(image,-dw/2,-dh/2,dw,dh);
    };
    const make = async q => {
      signal?.throwIfAborted();
      const blob = await encode(canvas,format,q,signal);
      signal?.throwIfAborted();
      return blob;
    };
    const fits = blob => blob.type===format && (!cap || blob.size<=cap);
    const result = async blob => {
      let previewBlob=blob;
      if(format==='image/tiff') previewBlob=await scaledPreview(canvas,1024);
      const thumbnailBlob=Math.max(width,height)>512?await scaledPreview(canvas,512):previewBlob;
      return {blob,width,height,previewBlob,thumbnailBlob};
    };
    for (let pass = 0; pass < 10; pass++) {
      render();
      let blob = await make(quality);
      if (fits(blob)) return result(blob);
      if (qualitySupported(format) && quality > .1) {
        let low = .1, high = quality;
        let best = await make(low);
        if (fits(best)) {
          for (let step = 0; step < 7; step++) {
            const q = (low + high) / 2;
            const trial = await make(q);
            if (fits(trial)) { best = trial; low = q; } else high = q;
          }
          return result(best);
        }
        blob = best;
      }
      if (mode!=='long' || !shrink || (width === 1 && height === 1)) break;
      const factor = Math.max(.25, Math.min(.75, Math.sqrt(cap / blob.size) * .9));
      width = Math.max(1, Math.floor(width * factor));
      height = Math.max(1, Math.floor(height * factor));
    }
    throw new Error('指定容量に収まりません。容量上限・解像度の設定を見直してください');
  } finally {
    releaseAvifWorker();image.close(); canvas.width = canvas.height = 1;
  }
}
export function outputName(name, format, used, prefix='', sequence=null, digits=3) {
  const stem = (sequence!==null ? prefix.slice(0,100) + '-' + String(sequence).padStart(digits,'0') : name.replace(/\.[^.]*$/, '')).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^[. ]+|[. ]+$/g, '').slice(0, 120) || 'image';
  const ext = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/tiff':'tiff','image/gif':'gif','image/bmp':'bmp','image/x-icon':'ico','image/avif':'avif','image/apng':'apng'}[format];
  let result = stem + '.' + ext, suffix = 2;
  while (used.has(result.toLowerCase())) result = stem + '-' + suffix++ + '.' + ext;
  used.add(result.toLowerCase());
  return result;
}
