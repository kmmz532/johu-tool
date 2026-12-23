import {initAuth,startOAuth,finishOAuth} from './assets/auth.js?v=1';
import {GitHub} from './assets/github.js?v=1';

const $=id=>document.getElementById(id);
let gh=null,repos=[],selected=null,files=[],currentFilter='all',fileQuery='',analysis={};
let markdown=null,sanitizer=null;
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
function iconFor(path){const ext=extension(path);return ({md:'▤',mdx:'▤',pdf:'▧',json:'{}',csv:'▦',txt:'≡',docx:'▧',xlsx:'▦',png:'▧',jpg:'▧',jpeg:'▧'})[ext]||'·';}
async function connect(token){gh=new GitHub(token);$('account-label').textContent='GitHub connected';$('logout').hidden=false;setStatus('リポジトリを取得しています…');await loadRepos();}
async function loadRepos(){repos=await gh.repos();renderRepos();show('picker');setStatus('');}
function renderRepos(){
 const q=$('repo-search').value.trim().toLowerCase();
 const list=repos.filter(r=>(currentFilter==='all'||(currentFilter==='private'?r.private:!r.private))&&(!q||(r.full_name+' '+(r.description||'')).toLowerCase().includes(q)));
 $('repo-list').innerHTML=list.map(r=>'<button class="repo-card" data-repo="'+esc(r.full_name)+'"><span class="repo-icon">⌘</span><span class="repo-main"><strong>'+esc(r.name)+'</strong><small>'+esc(r.owner.login)+' · '+esc(r.description||'説明なし')+'</small></span><span class="visibility '+(r.private?'private':'public')+'">'+(r.private?'PRIVATE':'PUBLIC')+'</span><span class="repo-arrow">→</span></button>').join('');
 $('repo-empty').hidden=list.length>0;
}
async function openRepo(name){
 selected=repos.find(r=>r.full_name===name);if(!selected)return;
 show('workspace');$('repo-title').textContent=selected.name;$('repo-meta').textContent=selected.full_name+' · '+(selected.private?'Private':'Public');
 $('tree').innerHTML='<div class="loading">ファイル構造を読み込んでいます…</div>';$('insights').innerHTML='<div class="loading">解析中…</div>';$('summary-grid').innerHTML='';
 $('file-view').hidden=true;
 try{
  const result=await gh.tree(selected);files=result.tree;analysis={};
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
function treeHtml(node,prefix=''){
 let html='';
 for(const [name,child] of Object.entries(node.dirs).sort((a,b)=>a[0].localeCompare(b[0]))){
  const path=prefix?prefix+'/'+name:name;
  html+='<details class="tree-folder" open><summary><span class="folder-icon">▸</span>'+esc(name)+'</summary><div class="tree-children">'+treeHtml(child,path)+'</div></details>';
 }
 for(const f of node.files.sort((a,b)=>a.path.localeCompare(b.path))){
  html+='<button class="file-row" data-path="'+esc(f.path)+'" title="'+esc(f.path)+'"><span class="file-icon">'+iconFor(f.path)+'</span><span>'+esc(f.path.split('/').pop())+'</span><small>'+formatSize(f.size)+'</small></button>';
 }
 return html;
}
function renderTree(){
 const q=fileQuery.trim().toLowerCase();
 const list=q?files.filter(f=>f.path.toLowerCase().includes(q)):files;
 $('tree').innerHTML=list.length?treeHtml(buildTree(list)):'<p class="empty">一致するファイルがありません。</p>';
}
async function analyzeContents(){
 const candidates=files.filter(f=>isTextFile(f)&&f.size<=200000).slice(0,80);
 const queue=[...candidates];let done=0;
 $('scan-state').textContent='内容を解析中 0/'+candidates.length;
 async function worker(){
  while(queue.length){
   const f=queue.shift();if(!f)break;
   try{const content=await gh.file(selected,f.path,f.sha);analysis[f.path]={category:categorize(f.path,content)};}
   catch(e){analysis[f.path]={category:categorize(f.path),error:true};}
   done++;$('scan-state').textContent='内容を解析中 '+done+'/'+candidates.length;
  }
 }
 await Promise.all(Array.from({length:Math.min(4,candidates.length)},worker));
 $('scan-state').textContent='内容解析済み';
}
function renderInsights(){
 const groups={};for(const f of files){const category=analysis[f.path]?.category||categorize(f.path);groups[category]=(groups[category]||0)+1;}
 const categories=Object.entries(groups).sort((a,b)=>b[1]-a[1]);
 const analyzed=Object.keys(analysis).length;
 $('summary-grid').innerHTML=[['FILES',files.length,'登録ファイル'],['CATEGORIES',categories.length,'情報カテゴリ'],['CONTENT SCAN',analyzed,'内容を確認したファイル']].map(x=>'<article class="metric"><small>'+x[0]+'</small><strong>'+x[1]+'</strong><span>'+x[2]+'</span></article>').join('');
 $('insights').innerHTML='<p class="insight-intro">フォルダ・ファイル名に加え、読み取り可能なテキストファイルの内容も確認して分類しています。リポジトリの内容は変更していません。</p><div class="category-list">'+(categories.length?categories.map(([name,count])=>'<button class="category-item" data-category="'+esc(name)+'"><span>'+esc(name)+'</span><strong>'+count+'</strong></button>').join(''):'<p>ファイルが見つかりません。</p>')+'</div><div class="suggestion"><strong>解析範囲</strong><p>'+analyzed+'件のテキストファイルを解析しました。1ファイル200KB以下・最大80件を対象にしています。PDFやOffice文書はファイル名と構造から仮分類します。</p></div>';
}
async function openFile(path){
 const f=files.find(x=>x.path===path);if(!f)return;
 $('file-view').hidden=false;$('file-view').innerHTML='<div class="file-view-head"><strong>'+esc(path)+'</strong><button id="close-file" class="quiet">閉じる</button></div><p class="loading">読み込み中…</p>';
 $('close-file').onclick=()=>{$('file-view').hidden=true;};
 try{
  if(f.size>500000){$('file-view').innerHTML='<div class="file-view-head"><strong>'+esc(path)+'</strong><button id="close-file" class="quiet">閉じる</button></div><p>ファイルが大きいためプレビューを省略しました。</p>';bindClose();return;}
  const content=await gh.file(selected,path,f.sha),ext=extension(path);
  const head='<div class="file-view-head"><strong>'+esc(path)+'</strong><button id="close-file" class="quiet">閉じる</button></div>';
  if(ext==='md'||ext==='mdx'){
   let body='<pre class="code-preview">'+esc(content)+'</pre>';
   if(markdown&&sanitizer){body='<article class="markdown-preview">'+sanitizer.sanitize(markdown.parse(content))+'</article>';}
   $('file-view').innerHTML=head+body;
  }else if(['png','jpg','jpeg','gif','webp','zip','docx','xlsx','pdf'].includes(ext)){
   $('file-view').innerHTML=head+'<p>この形式のプレビューには対応していません。ファイル名・サイズ・分類は確認できます。</p>';
  }else $('file-view').innerHTML=head+'<pre class="code-preview">'+esc(content)+'</pre>';
  bindClose();
 }catch(e){$('file-view').innerHTML='<p class="error">'+esc(e.message)+'</p>';}
}
function bindClose(){const b=$('close-file');if(b)b.onclick=()=>{$('file-view').hidden=true;};}
$('oauth').onclick=async()=>{try{await initAuth();await startOAuth();}catch(e){setStatus(e.message);}};
$('pat-form').onsubmit=async e=>{e.preventDefault();try{await connect($('pat').value.trim());$('pat').value='';}catch(err){setStatus(err.message);}};
$('refresh').onclick=async()=>{try{await loadRepos();}catch(e){setStatus(e.message);}};
$('repo-search').oninput=renderRepos;
$('file-search').oninput=e=>{fileQuery=e.target.value;renderTree();};
document.querySelectorAll('.filter').forEach(b=>b.onclick=()=>{currentFilter=b.dataset.filter;document.querySelectorAll('.filter').forEach(x=>x.classList.toggle('active',x===b));renderRepos();});
$('repo-list').onclick=e=>{const b=e.target.closest('[data-repo]');if(b)openRepo(b.dataset.repo);};
$('tree').onclick=e=>{const b=e.target.closest('[data-path]');if(b)openFile(b.dataset.path);};
$('insights').onclick=e=>{const category=e.target.closest('[data-category]');if(category){fileQuery='';$('file-search').value='';const name=category.dataset.category;const matches=files.filter(f=>(analysis[f.path]?.category||categorize(f.path))===name);$('tree').innerHTML=treeHtml(buildTree(matches));}};
$('change-repo').onclick=()=>show('picker');$('rescan').onclick=()=>openRepo(selected.full_name);
$('logout').onclick=()=>{gh=null;repos=[];selected=null;files=[];analysis={};$('account-label').textContent='';$('logout').hidden=true;show('welcome');setStatus('切断しました。');};
try{await initAuth();const auth=await finishOAuth();if(auth)await connect(auth.token);}catch(e){setStatus(e.message);}
