import {encodeIco,encodeApng} from './containers.js?v=15765b0b';
// Load optional codecs only for their specific formats.
let avifWorker;
export function releaseAvifWorker(){avifWorker?.terminate();avifWorker=null;}
function encodeAvif(canvas,quality,signal){
  signal?.throwIfAborted();
  const {width,height}=canvas,pixels=canvas.getContext('2d').getImageData(0,0,width,height).data;
  avifWorker ||= new Worker(new URL('./avif-worker.js?v=15765b0b',import.meta.url),{type:'module'});
  const worker=avifWorker;
  return new Promise((resolve,reject)=>{
    let timer;
    const clean=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);worker.onmessage=null;worker.onerror=null;worker.onmessageerror=null;};
    const fail=error=>{clean();releaseAvifWorker();reject(error);};
    const abort=()=>fail(signal.reason||new DOMException('Aborted','AbortError'));
    timer=setTimeout(()=>fail(new Error('AVIF処理がタイムアウトしました')),90000);
    signal?.addEventListener('abort',abort,{once:true});
    worker.onmessage=({data})=>{
      if(data.error||!(data.buffer instanceof ArrayBuffer)||!data.buffer.byteLength){fail(new Error(data.error||'AVIF出力が不正です'));return;}
      clean();resolve(new Blob([data.buffer],{type:'image/avif'}));
    };
    worker.onerror=event=>{event.preventDefault();fail(new Error('AVIFコーデックの読み込み・処理に失敗しました'));};
    worker.onmessageerror=()=>fail(new Error('AVIF処理結果を受信できません'));
    try{worker.postMessage({pixels,width,height,quality},[pixels.buffer]);}catch(error){fail(error);}
  });
}
const tiff = async () => (await import('https://cdn.jsdelivr.net/npm/utif@3.1.0/+esm')).default;
export const isTiff = file => file.type === 'image/tiff' || file.type === 'image/x-tiff' || /\.tiff?$/i.test(file.name || '');
export async function decodeTiff(file, pixelLimit) {
  const UTIF = await tiff(), buffer = await file.arrayBuffer();
  const pages = UTIF.decode(buffer), page = pages[0];
  const w = page?.t256?.[0], h = page?.t257?.[0];
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w*h > pixelLimit)
    throw new Error('TIFFの寸法が不正、または上限を超えています');
  UTIF.decodeImage(buffer, page);
  const rgba = UTIF.toRGBA8(page);
  if (rgba.length !== w*h*4) throw new Error('TIFFの画素データが不正です');
  return createImageBitmap(new ImageData(new Uint8ClampedArray(rgba.buffer,rgba.byteOffset,rgba.byteLength),w,h));
}
export async function encodeExtra(canvas,type,quality,signal) {
  const {width:w,height:h}=canvas;
  if(w*h>8_000_000)throw new Error('追加形式の出力は最大800万画素です');
  if(type==='image/x-icon')return encodeIco(canvas);
  if(type==='image/apng')return encodeApng(canvas);
  if(type==='image/avif')return encodeAvif(canvas,quality,signal);
  const rgba=canvas.getContext('2d').getImageData(0,0,w,h).data;
  if (type==='image/tiff') {
    const UTIF=await tiff();
    return new Blob([UTIF.encodeImage(rgba,w,h)],{type});
  }
  if(type==='image/bmp'){
    const {encode}=await import('https://cdn.jsdelivr.net/npm/fast-bmp@4.0.1/+esm');
    const rgb=new Uint8Array(w*h*3);
    for(let i=0,j=0;i<rgba.length;i+=4,j+=3)rgb.set(rgba.subarray(i,i+3),j);
    return new Blob([encode({width:w,height:h,data:rgb,bitsPerPixel:24,components:3,channels:3})],{type});
  }
  if(type!=='image/gif')throw new Error('未対応の出力形式です');
  const {GIFEncoder,quantize,applyPalette}=await import('https://cdn.jsdelivr.net/npm/gifenc@1.0.3/+esm');
  const palette=quantize(rgba,256);
  const index=applyPalette(rgba,palette);
  const gif=GIFEncoder();
  gif.writeFrame(index,w,h,{palette});
  gif.finish();
  return new Blob([gif.bytes()],{type});
}
