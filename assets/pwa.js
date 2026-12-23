// Register only after the first page has loaded.
if('serviceWorker' in navigator){
 const register=async()=>{try{
 const root=new URL('../',import.meta.url);
 await navigator.serviceWorker.register(new URL('sw.js',root),{scope:root.pathname,updateViaCache:'none'});
 const registration=await navigator.serviceWorker.ready;
 registration.active?.postMessage({type:'CACHE_PAGE'});
 }catch(error){console.warn('Offline support unavailable:',error.message);}};
 if(document.readyState==='complete')register();else window.addEventListener('load',register,{once:true});
}
