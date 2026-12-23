// Reuse the browser's PNG encoder; only wrap the already encoded PNG.
function png(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?.type==='image/png'?resolve(blob):reject(new Error('PNGを生成できません')),'image/png'));
}
export async function encodeIco(canvas){
  const {width,height}=canvas;
  if(width>256||height>256)throw new Error('ICOは幅・高さ256px以下です');
  const payload=await png(canvas),header=new Uint8Array(22),v=new DataView(header.buffer);
  v.setUint16(2,1,true);v.setUint16(4,1,true);
  header[6]=width===256?0:width;header[7]=height===256?0:height;
  v.setUint16(10,1,true);v.setUint16(12,32,true);v.setUint32(14,payload.size,true);v.setUint32(18,22,true);
  return new Blob([header,payload],{type:'image/x-icon'});
}
// PNG CRC-32; only used for the two short APNG control chunks.
function chunk(name,data){
  const bytes=new Uint8Array(12+data.length),v=new DataView(bytes.buffer);
  v.setUint32(0,data.length);bytes.set(new TextEncoder().encode(name),4);bytes.set(data,8);
  let crc=0xffffffff;
  for(const b of bytes.subarray(4,8+data.length)){
    crc^=b;
    for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  v.setUint32(8+data.length,(crc^0xffffffff)>>>0);return bytes;
}
export async function encodeApng(canvas){
  const payload=await png(canvas),head=new Uint8Array(await payload.slice(0,33).arrayBuffer());
  if(head.length!==33||new DataView(head.buffer).getUint32(8)!==13||String.fromCharCode(...head.subarray(12,16))!=='IHDR')throw new Error('PNGヘッダーが不正です');
  const actl=new Uint8Array(8);new DataView(actl.buffer).setUint32(0,1);
  const fctl=new Uint8Array(26),v=new DataView(fctl.buffer);
  v.setUint32(4,canvas.width);v.setUint32(8,canvas.height);v.setUint16(20,1);v.setUint16(22,1);
  return new Blob([head,chunk('acTL',actl),chunk('fcTL',fctl),payload.slice(33)],{type:'image/apng'});
}
