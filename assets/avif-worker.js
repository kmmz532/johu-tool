let encoder;
self.onmessage=async ({data:{pixels,width,height,quality}})=>{
  try{
    if(!encoder){
      const mod=await import('https://cdn.jsdelivr.net/npm/@jsquash/avif@2.1.1/encode.js/+esm');
      await mod.init();
      encoder=mod.default;
    }
    const buffer=await encoder(new ImageData(pixels,width,height),{quality:Math.round(quality*100),speed:8});
    self.postMessage({buffer},[buffer]);
  }catch(error){self.postMessage({error:String(error?.message||error)});}
};
