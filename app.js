import {initAuth,startOAuth,finishOAuth} from './assets/auth.js?v=1';
import {GitHub} from './assets/github.js?v=2';

const $=id=>document.getElementById(id);
let gh=null,repos=[],selected=null,files=[],currentFilter='all',fileQuery='',analysis={},activeCompany='',selectedPath='';
let markdown=null,sanitizer=null,pdfjsPromise=null,mammothPromise=null,xlsxPromise=null,activeMatchIndex=0;
let companyNotes={schemaVersion:1,companies:{}},companyNotesSha=null;
const COMPANY_NOTES_PATH='.johu/company-notes.json';
const openFolders=new Set();
const extractedText={};
const TOKEN_KEY='johu-oauth-token-v2',PAT_TOKEN_KEY='johu-pat-token-v1',LEGACY_TOKEN_KEY='johu-github-token-v1',REPO_KEY='johu-selected-repo-v1';
function savedValue(key){try{return localStorage.getItem(key)||'';}catch{return '';}}
function saveValue(key,value){try{if(value)localStorage.setItem(key,value);else localStorage.removeItem(key);}catch(e){setStatus('ブラウザの保存領域を利用できません。');}}

const CACHE_DB='johu-analysis-cache-v1',CACHE_STORE='documents',CACHE_LIMIT=50*1024*1024,CACHE_MAX_AGE=30*24*60*60*1000;
let cacheDbPromise;
function openCacheDb(){if(!('indexedDB'in window))return Promise.resolve(null);if(!cacheDbPromise)cacheDbPromise=new Promise(resolve=>{const req=indexedDB.open(CACHE_DB,1);req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(CACHE_STORE)){const st=db.createObjectStore(CACHE_STORE,{keyPath:'key'});st.createIndex('repo','repo',{unique:false});}};req.onsuccess=()=>resolve(req.result);req.onerror=()=>resolve(null);req.onblocked=()=>resolve(null);});return cacheDbPromise;}
async function cacheGet(repo,path,sha){const db=await openCacheDb();if(!db)return null;return new Promise(resolve=>{const req=db.transaction(CACHE_STORE,'readonly').objectStore(CACHE_STORE).get(repo+'|'+path);req.onsuccess=()=>{const x=req.result;if(!x||x.sha!==sha||Date.now()-x.updatedAt>CACHE_MAX_AGE)return resolve(null);const tx=db.transaction(CACHE_STORE,'readwrite');x.usedAt=Date.now();tx.objectStore(CACHE_STORE).put(x);resolve(x);};req.onerror=()=>resolve(null);});}
async function cachePut(repo,path,sha,text,category){const db=await openCacheDb();if(!db)return;const x={key:repo+'|'+path,repo,path,sha,text,category,bytes:new Blob([text]).size,updatedAt:Date.now(),usedAt:Date.now()};await new Promise(resolve=>{const tx=db.transaction(CACHE_STORE,'readwrite');tx.objectStore(CACHE_STORE).put(x);tx.oncomplete=resolve;tx.onerror=resolve;});await cachePrune(db,repo);}
async function cachePrune(db,repo){const all=await new Promise(resolve=>{const r=db.transaction(CACHE_STORE,'readonly').objectStore(CACHE_STORE).getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>resolve([]);});let total=all.reduce((n,x)=>n+(x.bytes||0),0);const remove=all.filter(x=>Date.now()-x.updatedAt>CACHE_MAX_AGE).map(x=>x.key);for(const x of all.filter(x=>x.repo===repo).sort((a,b)=>a.usedAt-b.usedAt)){if(total<=CACHE_LIMIT)break;if(!remove.includes(x.key)){remove.push(x.key);total-=x.bytes||0;}}if(remove.length)await new Promise(resolve=>{const tx=db.transaction(CACHE_STORE,'readwrite'),st=tx.objectStore(CACHE_STORE);remove.forEach(k=>st.delete(k));tx.oncomplete=resolve;tx.onerror=resolve;});}
async function cacheSyncRepo(repo,live){const db=await openCacheDb();if(!db)return;const all=await new Promise(resolve=>{const r=db.transaction(CACHE_STORE,'readonly').objectStore(CACHE_STORE).getAll();r.onsuccess=()=>resolve((r.result||[]).filter(x=>x.repo===repo));r.onerror=()=>resolve([]);});const set=new Set(live),stale=all.filter(x=>!set.has(x.path));if(stale.length)await new Promise(resolve=>{const tx=db.transaction(CACHE_STORE,'readwrite'),st=tx.objectStore(CACHE_STORE);stale.forEach(x=>st.delete(x.key));tx.oncomplete=resolve;tx.onerror=resolve;});}
async function cacheClear(){const db=await openCacheDb();if(!db)return false;return new Promise(resolve=>{const tx=db.transaction(CACHE_STORE,'readwrite');tx.objectStore(CACHE_STORE).clear();tx.oncomplete=()=>resolve(true);tx.onerror=()=>resolve(false);});}
try {
  const [m,d]=await Promise.all([
    import('https://cdn.jsdelivr.net/npm/marked@15.0.7/lib/marked.esm.js'),
    import('https://cdn.jsdelivr.net/npm/dompurify@3.2.6/+esm')
  ]);
  markdown=m.marked; sanitizer=d.default;
  markdown.setOptions({gfm:true,breaks:true});

} catch(e) { console.warn('Markdown preview libraries unavailable; using plain text.',e); }

const setStatus=s=>$('status').textContent=s;
function show(id){for(const name of ['welcome','picker','workspace'])$(name).hidden=name!==id;}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function formatSize(n){if(!n)return '';return n<1024?n+' B':(n/1024).toFixed(1)+' KB';}
function extension(path){return path.split('.').pop().toLowerCase();}
function isTextFile(f){const p=f.path.toLowerCase(),parts=p.split('/');if(parts.some(x=>x==='.env'||x.startsWith('.env.')||x.includes('secret')||x.includes('credential')||x.startsWith('id_rsa')||x.startsWith('id_ed25519'))||['.pem','.key','.p12','.pfx'].some(s=>p.endsWith(s)))return false;return /^(md|mdx|txt|text|json|csv|tsv|yaml|yml|toml|xml|html|htm|css|js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|c|h|cpp|sh|sql|log|ini|gitignore)$/i.test(extension(f.path));}
function categorize(path,content=''){
 const p=(path+' '+content.slice(0,12000)).toLowerCase();
 const rules=[
  ['選考状況',/選考状況|選考フロー|application.?tracker|応募管理|status.*(応募|選考)/],
  ['ES・応募書類',/entry.?sheet|エントリーシート|志望動機|自己pr|ガクチカ|es[\/. _-]|応募書類/],
  ['履歴書・職務経歴書',/resume|履歴書|職務経歴書|curriculum vitae|\bcv\b/],
  ['面接',/interview|面接|逆質問|想定質問|質問.*回答|回答.*質問/],
  ['企業研究',/company|企業研究|企業情報|会社概要|事業内容|競合分析|企業.*(強み|弱み)/],
  ['予定・締切',/schedule|calendar|予定|日程|deadline|締切|説明会.*日程/],
  ['タスク',/task|todo|タスク|やること|チェックリスト/],
  ['説明会・インターン',/event|説明会|インターン|internship|オープンカンパニー/],
  ['自己分析',/自己分析|強み|弱み|価値観|キャリアプラン|適性/]
 ];
 for(const [name,re] of rules)if(re.test(p))return name;
 return 'その他';
}
async function loadPdfjs(){
 if(!pdfjsPromise)pdfjsPromise=import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs').then(m=>{const lib=m.default||m;lib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';return lib;});
 return pdfjsPromise;
}
async function loadMammoth(){
 if(!mammothPromise)mammothPromise=import('https://cdn.jsdelivr.net/npm/mammoth@1.9.0/+esm').then(m=>m.default||m.mammoth||m);
 return mammothPromise;
}
async function loadXlsx(){
 if(!xlsxPromise)xlsxPromise=import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/xlsx.mjs').then(m=>m.default||m);
 return xlsxPromise;
}
function isDocumentFile(f){const p=f.path.toLowerCase(),parts=p.split('/');if(parts.some(x=>x==='.env'||x.startsWith('.env.')||x.includes('secret')||x.includes('credential')||x.startsWith('id_rsa')||x.startsWith('id_ed25519')))return false;return /\.(pdf|docx|xlsx|xls|csv)$/i.test(f.path);}
async function extractDocumentText(f){
 const ext=extension(f.path),bytes=await gh.blobBytes(selected,f.sha);
 if(ext==='pdf'){
  const pdfjs=await loadPdfjs();
  const doc=await pdfjs.getDocument({data:bytes}).promise;let text='';
  for(let n=1;n<=Math.min(doc.numPages,30);n++){
   const page=await doc.getPage(n),data=await page.getTextContent();
   text+='\n'+data.items.map(x=>x.str||'').join(' ');
  }
  return text.slice(0,60000);
 }
 if(ext==='docx'){
  const mammoth=await loadMammoth();
  const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  const result=await mammoth.extractRawText({arrayBuffer:buffer});
  return (result.value||'').slice(0,60000);
 }
 if(ext==='xlsx'||ext==='xls'||ext==='csv'){
  const xlsx=await loadXlsx();
  const book=xlsx.read(bytes,{type:'array',cellDates:true});
  return book.SheetNames.slice(0,12).map(name=>'【シート: '+name+'】\n'+xlsx.utils.sheet_to_csv(book.Sheets[name])).join('\n').slice(0,60000);
 }
 return '';
}
function extractCompanies(path,content){
 const found=new Set(),source=(path+'\n'+content.slice(0,50000)).replace(/[\r\t]+/g,' ');
 const legal='(?:株式会社|有限会社|合同会社|合資会社|合名会社)';
 const stop='(?:確認しました|確認済み|選考提出|提出完了|応募完了|選考状況|選考結果|面接結果|不採用|辞退|通過|不通過|応募済み|エントリー|について|しました|してください)';
 const clean=value=>{
  let name=value.replace(/[\s　]+/g,' ').trim();
  name=name.replace(new RegExp('[・／/：:]?'+stop+'.*$'),'').replace(/[・／/：:、。，,;；\s]+$/g,'').trim();
  if(!name||name.length>32||/^(?:株式会社|有限会社|合同会社|合資会社|合名会社)$/.test(name))return '';
  if(/^[・／/：:、。，,;；]/.test(name)||/(?:しました|してください|について)$/.test(name))return '';
  return name;
 };
 const patterns=[
  new RegExp(legal+'\\s*([ぁ-んァ-ヶ一-龠A-Za-z0-9][ぁ-んァ-ヶ一-龠A-Za-z0-9・＆&ー＿_（）()]{0,23})','g'),
  new RegExp('([ぁ-んァ-ヶ一-龠A-Za-z0-9][ぁ-んァ-ヶ一-龠A-Za-z0-9・＆&ー＿_（）()]{0,23}?)\\s*'+legal,'g')
 ];
 for(const re of patterns)for(const m of source.matchAll(re)){const name=clean(m[0]);if(name)found.add(name);}
 return [...found].slice(0,8);
}
function buildKnowledge(){
 const companies=new Map(),selections=[],docs=[],dates=[];
 for(const f of files){
  const content=extractedText[f.path]||'',category=analysis[f.path]?.category||categorize(f.path,content),source=f.path+'\n'+content;
  if(['選考状況','面接','予定・締切','説明会・インターン'].includes(category))selections.push(f);
  if(['ES・応募書類','履歴書・職務経歴書'].includes(category))docs.push(f);
  const status=(source.match(/書類選考|ES提出|一次面接|二次面接|最終面接|内定|不採用|辞退|説明会|応募済み|選考中|カジュアル面談/)||[])[0]||'';
  const dateMatches=[...source.matchAll(/20\d{2}(?:年|[-/.])\d{1,2}(?:月|[-/.])\d{1,2}日?/g)].map(x=>x[0]).slice(0,5);
  if(dateMatches.length)dates.push({file:f,dates:dateMatches});
  for(const name of extractCompanies(f.path,content)){
   if(!companies.has(name))companies.set(name,{name,files:[],categories:new Set(),statuses:new Set(),dates:new Set()});
   const item=companies.get(name);item.files.push(f);item.categories.add(category);
   if(status)item.statuses.add(status);
   for(const date of dateMatches)item.dates.add(date);
  }
 }
 for(const [name,note] of Object.entries(companyNotes.companies||{}))if(!companies.has(name))companies.set(name,{name,files:[],categories:new Set(['手動登録']),statuses:new Set(),dates:new Set(),note});
 return {companies:[...companies.values()].sort((a,b)=>b.files.length-a.files.length),selections,docs,dates};
}
function iconFor(path){const ext=extension(path);return ({md:'▤',mdx:'▤',pdf:'▧',json:'{}',csv:'▦',txt:'≡',docx:'▧',xlsx:'▦',png:'▧',jpg:'▧',jpeg:'▧'})[ext]||'·';}
async function connect(token,persistToken=true,tokenKey=TOKEN_KEY){
 if(persistToken){saveValue(tokenKey,token);saveValue(tokenKey===PAT_TOKEN_KEY?TOKEN_KEY:PAT_TOKEN_KEY,'');}
 else{saveValue(TOKEN_KEY,'');saveValue(PAT_TOKEN_KEY,'');}
 const client=new GitHub(token);setStatus('GitHubに接続しています…');
 try{
  const available=await client.repos();
  gh=client;repos=available;renderRepos();show('picker');
  $('account-label').textContent='GitHub connected';$('logout').hidden=false;setStatus('');
  const remembered=savedValue(REPO_KEY);
  if(remembered&&repos.some(r=>r.full_name===remembered))await openRepo(remembered);
  else if(remembered)setStatus('前回のリポジトリが見つかりません。別のリポジトリを選択してください。');
 }catch(error){
  gh=null;repos=[];selected=null;$('account-label').textContent='';$('logout').hidden=true;show('welcome');
  throw error;
 }
}
function isAuthError(error){return error?.status===401;}
async function loadRepos(){repos=await gh.repos();renderRepos();show('picker');setStatus('');}
function renderRepos(){
 const q=$('repo-search').value.trim().toLowerCase();
 const list=repos.filter(r=>(currentFilter==='all'||(currentFilter==='private'?r.private:!r.private))&&(!q||(r.full_name+' '+(r.description||'')).toLowerCase().includes(q)));
 $('repo-list').innerHTML=list.map(r=>'<button class="repo-card" data-repo="'+esc(r.full_name)+'"><span class="repo-icon">⌘</span><span class="repo-main"><strong>'+esc(r.name)+'</strong><small>'+esc(r.owner.login)+' · '+esc(r.description||'説明なし')+'</small></span><span class="visibility '+(r.private?'private':'public')+'">'+(r.private?'PRIVATE':'PUBLIC')+'</span>'+(r.full_name===savedValue(REPO_KEY)?'<span class="repo-remembered">前回選択</span>':'')+'<span class="repo-arrow">→</span></button>').join('');
 $('repo-empty').hidden=list.length>0;
}
async function openRepo(name){
 closeFile();activeCompany='';companyNotes={schemaVersion:1,companies:{}};companyNotesSha=null;selectedPath='';openFolders.clear();$('file-search').value='';fileQuery='';$('content-search-results').hidden=true;$('content-search-results').innerHTML='';
 selected=repos.find(r=>r.full_name===name);if(!selected)return;
 saveValue(REPO_KEY,selected.full_name);
 show('workspace');for(const key of Object.keys(extractedText))delete extractedText[key];$('repo-title').textContent=selected.name;$('repo-meta').textContent=selected.full_name+' · '+(selected.private?'Private':'Public');
 $('tree').innerHTML='<div class="loading">ファイル構造を読み込んでいます…</div>';$('insights').innerHTML='<div class="loading">解析中…</div>';$('summary-grid').innerHTML='';
 $('file-view').hidden=true;
 try{
  const result=await gh.tree(selected);files=result.tree;analysis={};await loadCompanyNotes();openFolders.clear();files.forEach(f=>{const p=f.path.split('/');if(p.length>1)openFolders.add(p[0]);});await cacheSyncRepo(selected.full_name,files.filter(f=>isTextFile(f)||isDocumentFile(f)).map(f=>f.path));
  $('file-count').textContent=files.length+' files';
  renderTree();await analyzeContents();renderInsights();
 }catch(e){$('tree').innerHTML='<p class="error">'+esc(e.message)+'</p>';$('insights').innerHTML='<p class="error">'+esc(e.message)+'</p>';}
}
function buildTree(items){
 const root={dirs:{},files:[]};
 for(const f of items){
  const parts=f.path.split('/');let node=root;
  parts.forEach((part,i)=>{if(i===parts.length-1)node.files.push(f);else node=node.dirs[part]??=( {dirs:{},files:[]} );});
 }
 return root;
}
function treeHtml(node,prefix='',autoOpen=new Set(),depth=0){
 let html='';
 for(const [name,child] of Object.entries(node.dirs).sort((a,b)=>a[0].localeCompare(b[0]))){
  const path=prefix?prefix+'/'+name:name;
  const count=countTreeFiles(child);
  const open=autoOpen.has(path)||openFolders.has(path);
  html+='<details class="tree-folder" data-folder="'+esc(path)+'" '+(open?'open':'')+'><summary><span class="folder-icon">▸</span><span class="folder-name">'+esc(name)+'</span><small class="folder-count">'+count+'</small></summary><div class="tree-children">'+treeHtml(child,path,autoOpen,depth+1)+'</div></details>';
 }
 for(const f of node.files.sort((a,b)=>a.path.localeCompare(b.path))){
  html+='<button class="file-row'+(selectedPath===f.path?' is-selected':'')+'" data-path="'+esc(f.path)+'" title="'+esc(f.path)+'"><span class="file-icon">'+iconFor(f.path)+'</span><span>'+esc(f.path.split('/').pop())+'</span><small>'+formatSize(f.size)+'</small></button>';
 }
 return html;
}
function countTreeFiles(node){return node.files.length+Object.values(node.dirs).reduce((n,child)=>n+countTreeFiles(child),0);}
function searchSnippet(text,index,term){
 const start=Math.max(0,index-85),end=Math.min(text.length,index+term.length+115);
 return (start?'…':'')+text.slice(start,end).replace(/\s+/g,' ').trim()+(end<text.length?'…':'');
}
function highlightTextHtml(text,query){
 if(!query)return esc(text);
 const lower=text.toLocaleLowerCase('ja'),needle=query.toLocaleLowerCase('ja');let out='',at=0,index;
 while((index=lower.indexOf(needle,at))!==-1){out+=esc(text.slice(at,index))+'<mark class="search-highlight">'+esc(text.slice(index,index+query.length))+'</mark>';at=index+query.length;}
 return out+esc(text.slice(at));
}
function highlightRenderedContent(root,query){
 if(!query)return;
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 const nodes=[];while(walker.nextNode())if(walker.currentNode.nodeValue.toLocaleLowerCase('ja').includes(query.toLocaleLowerCase('ja')))nodes.push(walker.currentNode);
 for(const node of nodes){
  const text=node.nodeValue,lower=text.toLocaleLowerCase('ja'),needle=query.toLocaleLowerCase('ja'),fragment=document.createDocumentFragment();let at=0,index;
  while((index=lower.indexOf(needle,at))!==-1){fragment.append(document.createTextNode(text.slice(at,index)));const mark=document.createElement('mark');mark.className='search-highlight';mark.textContent=text.slice(index,index+query.length);fragment.append(mark);at=index+query.length;}
  fragment.append(document.createTextNode(text.slice(at)));node.parentNode.replaceChild(fragment,node);
 }
}
function renderContentSearch(query){
 const host=$('content-search-results'),q=query.trim().toLocaleLowerCase('ja');
 if(!q){host.hidden=true;host.innerHTML='';return;}
 const hits=[];
 for(const f of files){
  const content=extractedText[f.path];if(!content)continue;
  const lower=content.toLocaleLowerCase('ja');let from=0,count=0;
  while((from=lower.indexOf(q,from))!==-1&&count<3){hits.push({file:f,index:from,snippet:searchSnippet(content,from,q)});from+=Math.max(1,q.length);count++;}
 }
 host.hidden=false;
 host.innerHTML='<div class="content-search-head"><strong>本文検索の結果</strong><span>'+hits.length+' 件'+(hits.length>=100?'以上':'')+'</span></div>'+(hits.length?hits.slice(0,100).map((hit,i)=>'<button class="content-hit" data-content-path="'+esc(hit.file.path)+'" data-hit-index="'+hit.index+'"><strong>'+esc(hit.file.path)+'</strong><span>'+esc(hit.snippet)+'</span></button>').join(''):'<p class="empty">'+(Object.keys(extractedText).length?'一致する内容がありません。':'文書の解析が完了すると検索できます。')+'</p>')+'<p class="content-search-note">解析済み '+Object.keys(extractedText).length+' ファイルが対象です。現在の解析上限は100ファイルです。</p>';
}
function renderTree(){
 const q=fileQuery.trim().toLowerCase(),list=q?files.filter(f=>f.path.toLowerCase().includes(q)):files;
 const autoOpen=new Set();
 if(q)for(const f of list){const parts=f.path.split('/');for(let i=1;i<parts.length;i++)autoOpen.add(parts.slice(0,i).join('/'));}
 $('tree').innerHTML=list.length?treeHtml(buildTree(list),'',autoOpen):(q?'<p class="empty">ファイル名・パスに一致するファイルはありません。本文の検索結果は上に表示しています。</p>':'<p class="empty">ファイルがありません。</p>');
 const count=$('tree-match-count');if(count)count.textContent=q?(list.length+' 件'):(files.length+' 件');
 const expand=$('tree-expand');if(expand)expand.disabled=!list.length;
 const collapse=$('tree-collapse');if(collapse)collapse.disabled=!list.length;
}
async function analyzeContents(){
 const repo=selected.full_name;
 const supported=files.filter(f=>f.path!==COMPANY_NOTES_PATH&&(isTextFile(f)||isDocumentFile(f)));
 const oversized=supported.filter(f=>(f.size||0)>1500000);
 const eligible=supported.filter(f=>(f.size||0)<=1500000).sort((a,b)=>{const score=f=>(/企業|会社|選考|面接|応募|es|履歴書|resume|schedule|予定|task|todo/i.test(f.path)?10:0)+(isDocumentFile(f)?3:0);return score(b)-score(a);});
 const candidates=eligible.slice(0,100),candidatePaths=new Set(candidates.map(f=>f.path));
 for(const f of files){
  if(f.path===COMPANY_NOTES_PATH){analysis[f.path]={status:'success',kind:'json',category:'企業研究',reason:'Johuの手入力企業情報'};continue;}
  if(!supported.includes(f))analysis[f.path]={status:'unsupported',kind:extension(f.path),reason:'本文抽出に対応していない形式'};
  else if((f.size||0)>1500000)analysis[f.path]={status:'oversized',kind:extension(f.path),reason:'1ファイル1.5MBの上限を超過'};
  else if(!candidatePaths.has(f.path))analysis[f.path]={status:'limit',kind:extension(f.path),reason:'解析上限100ファイルの対象外'};
 }
 const queue=[...candidates];let done=0,failed=0;
 $('scan-state').textContent='内容を解析中 0/'+candidates.length;
 async function worker(){while(queue.length){const f=queue.shift();if(!f)break;try{
  const cached=await cacheGet(repo,f.path,f.sha);let content;
  if(cached){content=cached.text;analysis[f.path]={category:cached.category,extracted:true,status:'success',kind:extension(f.path),cached:true};}
  else{content=isDocumentFile(f)?await extractDocumentText(f):await gh.file(selected,f.path,f.sha);const category=categorize(f.path,content);await cachePut(repo,f.path,f.sha,content,category);analysis[f.path]={category,extracted:true,status:'success',kind:extension(f.path),cached:false};}
  extractedText[f.path]=content;
 }catch(e){failed++;const reason=normalizeAnalysisError(e);analysis[f.path]={category:categorize(f.path),status:'failed',error:true,errorMessage:reason,reason,kind:extension(f.path)};}
 done++;$('scan-state').textContent='内容を解析中 '+done+'/'+candidates.length;}}
 await Promise.all(Array.from({length:Math.min(3,candidates.length)},worker));
 const cachedCount=Object.values(analysis).filter(x=>x.cached).length;
 const success=Object.values(analysis).filter(x=>x.status==='success').length;
 $('scan-state').textContent='解析成功 '+success+' / '+files.length+' ファイル · '+failed+'件失敗';
}
function normalizeAnalysisError(error){
 const raw=String(error?.message||error||'原因不明のエラー');
 const status=Number(error?.status||error?.statusCode||raw.match(/(?:HTTP|status|ステータス)[^0-9]{0,8}(401|403|404|429|5\\d\\d)/i)?.[1]);
 if(status===401)return 'GitHub認証エラー（401）。再ログインしてください。';
 if(status===403)return 'GitHub APIのアクセス拒否（403）。権限またはAPI利用制限を確認してください。';
 if(status===404)return 'ファイルが見つからないか、読み取り権限がありません（404）。';
 if(status===429)return 'GitHub APIの利用制限に達しました（429）。時間をおいて再解析してください。';
 if(status>=500&&status<600)return 'GitHub側で一時的なエラーが発生しました（'+status+'）。';
 if(/network|fetch failed|failed to fetch|ネットワーク|通信/i.test(raw))return '通信エラー。ネットワーク接続を確認して再解析してください。';
 if(/pdf|invalid.*pdf|文書.*解析/i.test(raw))return '文書の解析に失敗しました。ファイル形式や破損を確認してください。';
 return raw.length>180?raw.slice(0,177)+'…':raw;
}
function renderAnalysisReport(){
 const groups=[
  ['failed','読取失敗','errorMessage'],
  ['oversized','サイズ超過','reason'],
  ['limit','解析上限外','reason'],
  ['unsupported','非対応形式','reason']
 ];
 const counts=groups.map(([status])=>[status,Object.values(analysis).filter(x=>x.status===status).length]);
 const success=Object.values(analysis).filter(x=>x.status==='success').length;
 const failed=counts.reduce((n,x)=>n+x[1],0);
 const rows=groups.map(([status,label,detail])=>{
  const items=files.filter(f=>analysis[f.path]?.status===status);
  if(!items.length)return '';
  return '<details class="analysis-group '+(status==='failed'?'analysis-failed':'')+'" '+(status==='failed'?'open':'')+'><summary><span>'+label+'</span><strong>'+items.length+'件</strong></summary><div class="analysis-files">'+items.map(f=>'<div class="analysis-file"><button class="analysis-file-open" data-open-path="'+esc(f.path)+'">'+esc(f.path)+'</button><small>'+esc(analysis[f.path]?.[detail]||'詳細なし')+'</small></div>').join('')+'</div></details>';
 }).join('');
 return '<section class="analysis-report"><div class="analysis-report-head"><strong>ファイル別の解析結果</strong><span>'+success+'件成功 · '+failed+'件対象外/失敗</span></div><p class="analysis-report-note">成功は本文を抽出できたファイルです。対象外・失敗は理由を展開して確認できます。</p>'+ (rows||'<p class="analysis-report-empty">解析対象外・失敗したファイルはありません。</p>')+'</section>';
}
async function loadCompanyNotes(){
 companyNotes={schemaVersion:1,companies:{}};companyNotesSha=null;
 try{
  const data=await gh.request('/repos/'+selected.full_name+'/contents/'+COMPANY_NOTES_PATH+'?ref='+encodeURIComponent(selected.default_branch||'main'));
  if(data.encoding!=='base64')throw Error('企業メモの保存形式を読み取れません。');
  const binary=atob(data.content.replace(/\s/g,''));
  const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  const parsed=JSON.parse(new TextDecoder('utf-8').decode(bytes));
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||!parsed.companies||typeof parsed.companies!=='object'||Array.isArray(parsed.companies))throw Error('企業メモのJSON形式が正しくありません。');
  companyNotes={schemaVersion:1,companies:parsed.companies};companyNotesSha=data.sha;
 }catch(error){if(error.status!==404)throw error;}
}
async function saveCompanyNote(name,note){
 const path=COMPANY_NOTES_PATH;
 let latest={schemaVersion:1,companies:{}},sha=null;
 try{
  const current=await gh.request('/repos/'+selected.full_name+'/contents/'+path+'?ref='+encodeURIComponent(selected.default_branch||'main'));
  const binary=atob(current.content.replace(/\s/g,'')),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  const parsed=JSON.parse(new TextDecoder('utf-8').decode(bytes));
  if(parsed&&parsed.companies&&typeof parsed.companies==='object'&&!Array.isArray(parsed.companies))latest={schemaVersion:1,companies:parsed.companies};
  sha=current.sha;
 }catch(error){if(error.status!==404)throw error;}
 latest.companies[name]=note;
 const content=JSON.stringify(latest,null,2)+'\n',bytes=new TextEncoder().encode(content);
 let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 const body={message:'企業情報を更新: '+name,content:btoa(binary),branch:selected.default_branch||'main'};
 if(sha)body.sha=sha;
 const result=await gh.request('/repos/'+selected.full_name+'/contents/'+path,{method:'PUT',body});
 companyNotes=latest;companyNotesSha=result.content?.sha||null;
 const file={path,sha:companyNotesSha,size:bytes.length};
 const existing=files.findIndex(f=>f.path===path);if(existing>=0)files[existing]=file;else files.push(file);
 extractedText[path]=content;analysis[path]={status:'success',kind:'json',category:'企業研究'};
 renderTree();renderInsights();$('scan-state').textContent='企業情報をGitHubに保存しました。';
}
function renderCompanyDetail(knowledge){
 const item=knowledge.companies.find(x=>x.name===activeCompany);
 if(!item)return '';
 const rows=item.files.map(f=>'<article class="company-source"><div><strong>'+esc(f.path.split('/').pop())+'</strong><small>'+esc(analysis[f.path]?.category||categorize(f.path,extractedText[f.path]||''))+' · '+formatSize(f.size)+'</small></div><button class="related-file" data-open-path="'+esc(f.path)+'">ファイルを開く</button></article>').join('');
 const note=companyNotes.companies?.[item.name]||{};
 return '<section class="company-detail"><div class="company-detail-head"><div><div class="eyebrow">COMPANY PROFILE · EDITABLE</div><h3>'+esc(item.name)+'</h3></div><button class="quiet" data-close-company>閉じる</button></div><p class="company-note">自動検出情報とは別に、手入力の企業情報を保存できます。保存すると選択中のGitHubリポジトリにコミットされます。</p>'+(item.statuses.size?'<p class="company-detected">ファイル内の選考語句: '+[...item.statuses].map(esc).join(' / ')+'</p>':'')+(item.dates.size?'<p class="company-detected">ファイル内の日付候補: '+[...item.dates].map(esc).join('、')+'</p>':'')+'<form class="company-edit-form" data-company-edit><label>業界<input name="industry" value="'+esc(note.industry||'')+'" placeholder="例：IT・ソフトウェア"></label><label>公式サイト<input name="website" type="url" value="'+esc(note.website||'')+'" placeholder="https://example.com"></label><label>選考状況<input name="selectionStatus" value="'+esc(note.selectionStatus||'')+'" placeholder="例：一次面接通過・最終面接予定"></label><label>企業メモ・事業内容・志望理由<textarea name="memo" rows="5" placeholder="企業の特徴、興味を持った理由、確認したいことなど">'+esc(note.memo||'')+'</textarea></label><div class="company-edit-actions"><span class="company-note">保存先: '+COMPANY_NOTES_PATH+'</span><button class="primary" type="submit" data-save-company>GitHubに保存</button></div></form><div class="company-sources">'+rows+'</div></section>';
}
function renderInsights(){
 const groups={};for(const f of files){const category=analysis[f.path]?.category||categorize(f.path);groups[category]=(groups[category]||0)+1;}
 const categories=Object.entries(groups).sort((a,b)=>b[1]-a[1]);
 const docs=Object.entries(analysis).filter(([path,x])=>path!==COMPANY_NOTES_PATH&&x.status==='success').length,analyzed=Object.entries(analysis).filter(([path,x])=>path!==COMPANY_NOTES_PATH&&(x.status==='success'||x.status==='failed')).length,knowledge=buildKnowledge();
 $('summary-grid').innerHTML=[['FILES',files.length,'登録ファイル'],['COMPANIES',knowledge.companies.length,'企業候補'],['DOCUMENTS',docs,'内容を抽出したファイル']].map(x=>'<article class="metric"><small>'+x[0]+'</small><strong>'+x[1]+'</strong><span>'+x[2]+'</span></article>').join('');
 $('insights').innerHTML='<p class="insight-intro">既存ファイルを読み取り、企業候補を横断して整理します。手入力の企業情報は専用ファイルに分けてGitHubへ保存できます。</p><div class="category-list">'+(categories.length?categories.map(([name,count])=>'<button class="category-item" data-category="'+esc(name)+'"><span>'+esc(name)+'</span><strong>'+count+'</strong></button>').join(''):'<p>ファイルが見つかりません。</p>')+'</div><div class="suggestion"><strong>解析対象</strong><p>テキスト・PDF・Word・Excelを最大100件、1ファイル1.5MB以下で解析。PDFは先頭30ページ、各文書は最大60,000文字まで抽出します。'+(analyzed-docs)+'件は対象外または抽出できませんでした。</p></div>'+renderAnalysisReport();
 const companyHtml=knowledge.companies.length?knowledge.companies.slice(0,30).map(item=>'<article class="knowledge-item"><button class="company-open" data-company="'+esc(item.name)+'">'+esc(item.name)+' <span>詳細を見る →</span></button><small>'+[...item.categories].map(esc).join(' · ')+'</small>'+(item.statuses.size?'<span class="signal-status">'+[...item.statuses].map(esc).join(' / ')+'</span>':'')+(item.dates.size?'<small>日付候補: '+[...item.dates].slice(0,3).map(esc).join('、')+(item.dates.size>3?' ほか'+(item.dates.size-3)+'件':'')+'</small>':'')+'<div>'+item.files.map(f=>'<button class="related-file" data-open-path="'+esc(f.path)+'">'+esc(f.path.split('/').pop())+'</button>').join('')+'</div></article>').join(''):'<p class="empty">企業名の候補はまだ見つかりません。</p>';
 const section=(title,list)=>'<section class="knowledge-section"><h3>'+title+' <small>'+list.length+'</small></h3>'+(list.length?list.slice(0,20).map(f=>'<button class="knowledge-file" data-open-path="'+esc(f.path)+'"><span>'+esc(f.path.split('/').pop())+'</span><small>'+esc(f.path)+'</small></button>').join(''):'<p class="empty">該当ファイルなし</p>')+'</section>';
 $('knowledge').innerHTML='<div class="knowledge-head"><div><div class="eyebrow">CROSS-FILE VIEW</div><h2>就活情報の横断整理</h2></div><form id="company-add-form" class="company-add-form"><input name="companyName" placeholder="企業名を追加" aria-label="企業名" required maxlength="100"><button class="secondary" type="submit">企業を追加</button></form></div>'+renderCompanyDetail(knowledge)+'<section class="knowledge-section"><h3>企業候補 <small>'+knowledge.companies.length+'</small></h3>'+companyHtml+'</section>'+section('選考・面接・予定',knowledge.selections)+section('応募書類・履歴書',knowledge.docs)+section('日付が見つかったファイル',knowledge.dates.map(x=>x.file));
}
async function openFile(path,searchHit=null){
 const f=files.find(x=>x.path===path);if(!f)return;
 selectedPath=path;
 $('tree').querySelectorAll('.file-row').forEach(x=>x.classList.toggle('is-selected',x.dataset.path===path));
 const view=$('file-view');view.hidden=false;let crumbPath='';const parts=path.split('/');const crumbs=parts.map((part,i)=>{crumbPath=crumbPath?crumbPath+'/'+part:part;return i===parts.length-1?'<span class="crumb current">'+esc(part)+'</span>':'<button class="crumb crumb-link" data-folder-path="'+esc(crumbPath)+'">'+esc(part)+'</button>';}).join('<span class="crumb-sep">/</span>');const head='<div class="file-view-head"><div class="file-view-title"><span class="eyebrow">FILE PREVIEW</span><nav class="file-breadcrumb" aria-label="ファイルの場所">'+crumbs+'</nav><strong>'+esc(path)+'</strong></div><div class="file-view-actions">'+(searchHit?'<div class="match-nav"><button id="match-prev" class="tree-tool" aria-label="前の一致箇所">↑</button><span id="match-count" class="match-count">検索中</span><button id="match-next" class="tree-tool" aria-label="次の一致箇所">↓</button></div>':'')+'<button id="close-file" class="quiet">閉じる</button></div></div>';view.innerHTML=head+'<p class="loading">読み込み中…</p>';
 view.scrollIntoView({behavior:'smooth',block:'start'});
 try{
  if((f.size||0)>1500000){view.innerHTML=head+'<p>1.5MBを超えるファイルのプレビューは省略しました。</p>';bindClose();return;}
  const ext=extension(path);
  if(isDocumentFile(f)){
   const text=extractedText[path]||await extractDocumentText(f);extractedText[path]=text;
   view.innerHTML=head+'<pre class="code-preview">'+(searchHit?highlightTextHtml(text,searchHit.query):esc(text||'文書からテキストを抽出できませんでした。'))+'</pre>';
  }else if(['png','jpg','jpeg','gif','webp'].includes(ext)){
   const bytes=await gh.blobBytes(selected,f.sha),blob=new Blob([bytes]),url=URL.createObjectURL(blob);
   view.innerHTML=head+'<div class="image-preview"><img src="'+url+'" alt="'+esc(path)+'"></div>';
   view.querySelector('img').addEventListener('load',()=>{view.dataset.objectUrl=url;},{once:true});
   view.dataset.objectUrl=url;
  }else if(ext==='zip'){
   view.innerHTML=head+'<p>ZIPファイルの内容プレビューには対応していません。</p>';
  }else{
   const content=extractedText[path]||await gh.file(selected,path,f.sha);
   if(ext==='md'||ext==='mdx'){
    let body='<pre class="code-preview">'+esc(content)+'</pre>';
    if(markdown&&sanitizer)body='<article class="markdown-preview">'+sanitizer.sanitize(markdown.parse(content))+'</article>';
    view.innerHTML=head+body;
    if(searchHit&&markdown&&sanitizer)highlightRenderedContent(view.querySelector('.markdown-preview'),searchHit.query);
    else if(searchHit){const pre=view.querySelector('.code-preview');if(pre)pre.innerHTML=highlightTextHtml(content,searchHit.query);}
   }else view.innerHTML=head+'<pre class="code-preview">'+(searchHit?highlightTextHtml(content,searchHit.query):esc(content))+'</pre>';
  }
  bindClose();
  if(searchHit){activeMatchIndex=0;updateMatchNavigation(true);}
 }catch(e){view.innerHTML=head+'<p class="error">'+esc(e.message)+'</p>';bindClose();}
}
function updateMatchNavigation(scroll=false){const view=$('file-view'),marks=[...view.querySelectorAll('.search-highlight')];if(!marks.length)return;activeMatchIndex=(activeMatchIndex+marks.length)%marks.length;marks.forEach((m,i)=>m.classList.toggle('search-highlight-active',i===activeMatchIndex));const count=$('match-count');if(count)count.textContent=(activeMatchIndex+1)+' / '+marks.length;if(scroll)marks[activeMatchIndex].scrollIntoView({behavior:'smooth',block:'center'});}
function moveMatch(delta){const marks=$('file-view').querySelectorAll('.search-highlight');if(!marks.length)return;activeMatchIndex=(activeMatchIndex+delta+marks.length)%marks.length;updateMatchNavigation(true);}
function closeFile(){
 const view=$('file-view'),url=view.dataset.objectUrl;
 if(url)URL.revokeObjectURL(url);
 delete view.dataset.objectUrl;view.hidden=true;view.innerHTML='';
 document.querySelectorAll('.file-row.is-selected').forEach(x=>x.classList.remove('is-selected'));
}
function bindClose(){const b=$('close-file');if(b)b.onclick=closeFile;const prev=$('match-prev'),next=$('match-next');if(prev)prev.onclick=()=>moveMatch(-1);if(next)next.onclick=()=>moveMatch(1);}
$('oauth').onclick=async()=>{try{await initAuth();await startOAuth();}catch(e){setStatus(e.message);}};
$('pat-visibility').onclick=()=>{const input=$('pat'),visible=input.type==='password';input.type=visible?'text':'password';$('pat-visibility').textContent=visible?'隠す':'表示';$('pat-visibility').setAttribute('aria-pressed',String(visible));};
$('pat-form').onsubmit=async e=>{e.preventDefault();try{await connect($('pat').value.trim(),true,PAT_TOKEN_KEY);$('pat').value='';}catch(err){setStatus(err.message);}};
$('refresh').onclick=async()=>{try{await loadRepos();}catch(e){setStatus(e.message);}};
$('repo-search').oninput=renderRepos;
$('file-search').oninput=e=>{fileQuery=e.target.value;renderTree();renderContentSearch(e.target.value);};
$('content-search-results').onclick=e=>{const hit=e.target.closest('[data-content-path]');if(hit)openFile(hit.dataset.contentPath,{query:$('file-search').value,index:Number(hit.dataset.hitIndex)||0});};
$('file-view').addEventListener('keydown',e=>{if(e.key==='F3'){e.preventDefault();moveMatch(e.shiftKey?-1:1);}});
$('tree-expand').onclick=()=>{$('tree').querySelectorAll('details.tree-folder').forEach(d=>{d.open=true;openFolders.add(d.dataset.folder);});};
$('tree-collapse').onclick=()=>{$('tree').querySelectorAll('details.tree-folder').forEach(d=>{d.open=false;openFolders.delete(d.dataset.folder);});};
$('tree').addEventListener('toggle',e=>{const d=e.target;if(!d.matches('details.tree-folder'))return;const path=d.dataset.folder;if(d.open)openFolders.add(path);else openFolders.delete(path);},{capture:true});
document.querySelectorAll('.filter').forEach(b=>b.onclick=()=>{currentFilter=b.dataset.filter;document.querySelectorAll('.filter').forEach(x=>x.classList.toggle('active',x===b));renderRepos();});
$('repo-list').onclick=e=>{const b=e.target.closest('[data-repo]');if(b)openRepo(b.dataset.repo);};
$('tree').onclick=e=>{const b=e.target.closest('[data-path]');if(b)openFile(b.dataset.path);};
$('file-view').onclick=e=>{const b=e.target.closest('[data-folder-path]');if(!b)return;const path=b.dataset.folderPath;$('file-search').value='';fileQuery='';const parts=path.split('/');for(let i=1;i<=parts.length;i++)openFolders.add(parts.slice(0,i).join('/'));renderTree();const folder=$('tree').querySelector('details[data-folder="'+CSS.escape(path)+'"]');if(folder){folder.open=true;folder.scrollIntoView({behavior:'smooth',block:'nearest'});}};
$('knowledge').addEventListener('submit',async e=>{
 const add=e.target.closest('#company-add-form');
 if(add){e.preventDefault();const name=new FormData(add).get('companyName')?.trim();if(!name)return;companyNotes.companies[name]??={industry:'',website:'',selectionStatus:'',memo:''};activeCompany=name;renderInsights();return;}
 const form=e.target.closest('[data-company-edit]');
 if(form){e.preventDefault();const data=new FormData(form),name=activeCompany;if(!name)return;const note={industry:String(data.get('industry')||'').trim(),website:String(data.get('website')||'').trim(),selectionStatus:String(data.get('selectionStatus')||'').trim(),memo:String(data.get('memo')||'').trim()};const button=form.querySelector('[data-save-company]');button.disabled=true;button.textContent='保存中…';try{await saveCompanyNote(name,note);}catch(error){$('scan-state').textContent='保存に失敗しました: '+error.message;button.disabled=false;button.textContent='再試行';}}
});
$('knowledge').onclick=e=>{const c=e.target.closest('[data-company]');if(c){activeCompany=c.dataset.company;renderInsights();return;}if(e.target.closest('[data-close-company]')){activeCompany='';renderInsights();return;}const b=e.target.closest('[data-open-path]');if(b)openFile(b.dataset.openPath);};
$('insights').onclick=e=>{const file=e.target.closest('[data-open-path]');if(file){openFile(file.dataset.openPath);return;}const category=e.target.closest('[data-category]');if(category){fileQuery='';$('file-search').value='';const name=category.dataset.category;const matches=files.filter(f=>(analysis[f.path]?.category||categorize(f.path))===name);$('tree').innerHTML=treeHtml(buildTree(matches));}};
$('change-repo').onclick=()=>show('picker');$('rescan').onclick=()=>openRepo(selected.full_name);$('clear-cache').onclick=async()=>{if(!confirm('このブラウザに保存された解析キャッシュをすべて削除しますか？'))return;const ok=await cacheClear();$('scan-state').textContent=ok?'解析キャッシュを削除しました。':'キャッシュを削除できませんでした。';};
$('logout').onclick=()=>{gh=null;repos=[];selected=null;files=[];analysis={};for(const key of Object.keys(extractedText))delete extractedText[key];saveValue(TOKEN_KEY,'');saveValue(PAT_TOKEN_KEY,'');$('account-label').textContent='';$('logout').hidden=true;show('welcome');setStatus('ログアウトしました。前回のリポジトリ選択は保存されています。');};
try{
 saveValue(LEGACY_TOKEN_KEY,'');
 await initAuth();const auth=await finishOAuth();
 if(auth)await connect(auth.token);
 else{
  const tokenKey=savedValue(TOKEN_KEY)?TOKEN_KEY:PAT_TOKEN_KEY;
  const token=savedValue(tokenKey);
  if(token){
   try{await connect(token,true,tokenKey);}
   catch(error){
    if(isAuthError(error)){saveValue(tokenKey,'');setStatus('保存された認証情報が失効しています。もう一度GitHubに接続してください。');}
    else setStatus('GitHubへの再接続に失敗しました。通信状況やAPI利用制限を確認して、もう一度お試しください。');
   }
  }
 }
}catch(error){setStatus(error.message);}
