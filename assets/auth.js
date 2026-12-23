import { oauth, sharedOAuth } from '../config.js?v=1';
const relayUrl = sharedOAuth.relayUrl;
const key = 'johu-oauth-v1';
const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export let configured = false, shared = false;
let settings = oauth;
export async function initAuth() {
  shared = !(oauth.clientId || oauth.workerUrl);
  const data = shared ? sharedOAuth : oauth;
  const url = new URL(data.workerUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw Error('OAuth Worker URL is invalid');
  if (shared) { const relay = new URL(relayUrl); if (relay.protocol !== 'https:' || relay.username || relay.password || relay.search || relay.hash) throw Error('OAuth relay URL is invalid'); }
  settings = { clientId: data.clientId, workerUrl: url.origin };
  configured = true;
}
export function callbackUrl(){ return new URL('./', location.href).href; }
export async function startOAuth(){
  if(!configured) throw Error('OAuth is not configured');
  const state=base64url(crypto.getRandomValues(new Uint8Array(32))), verifier=base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge=base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  const redirect=callbackUrl();
  sessionStorage.setItem(key,JSON.stringify({state,verifier,redirect,created:Date.now(),shared,workerUrl:settings.workerUrl,clientId:settings.clientId}));
  const url=new URL('https://github.com/login/oauth/authorize');
  url.search=new URLSearchParams({client_id:settings.clientId,redirect_uri:redirect,state,scope:'repo read:org',code_challenge:challenge,code_challenge_method:'S256'});
  if(shared){url.searchParams.set('redirect_uri',relayUrl);url.searchParams.set('state',base64url(new TextEncoder().encode(JSON.stringify({r:redirect,s:state}))));url.searchParams.delete('code_challenge');url.searchParams.delete('code_challenge_method');}
  location.assign(url);
}
export async function finishOAuth(){
  const url=new URL(location.href); if(!url.searchParams.has('code')&&!url.searchParams.has('error')) return null;
  const code=url.searchParams.get('code'),state=url.searchParams.get('state'),error=url.searchParams.get('error');
  for(const k of ['code','state','error','error_description','error_uri']) url.searchParams.delete(k); history.replaceState(null,'',url);
  const raw=sessionStorage.getItem(key);sessionStorage.removeItem(key);if(error)throw Error('OAuth: '+error);
  const saved=raw?JSON.parse(raw):null;
  if(!configured||!saved||state!==saved.state||!code||Date.now()-saved.created>600000||saved.redirect!==callbackUrl())throw Error('OAuth state expired or invalid');
  if(saved.shared!==shared||saved.workerUrl!==settings.workerUrl||saved.clientId!==settings.clientId)throw Error('OAuth configuration changed; restart login');
  const endpoint=new URL(shared?'/github/token':'/token',settings.workerUrl);
  const res=await fetch(endpoint,{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(shared?{code}:{code,code_verifier:saved.verifier,redirect_uri:saved.redirect})});
  if(!res.ok)throw Error('OAuth exchange failed: '+res.status);
  const data=await res.json();if(typeof data.access_token!=='string'||!data.access_token)throw Error('OAuth token missing');
  return {token:data.access_token};
}