import {initAuth,startOAuth,finishOAuth} from './assets/auth.js?v=1';
import {GitHub} from './assets/github.js?v=1';
const $=id=>document.getElementById(id);
let gh=null,repos=[],selected=null,files=[],currentFilter='all';
const setStatus=(s)=>$('status').textContent=s;
function show(id){for(const name of ['welcome','picker','workspace'])$(name).hidden=name!==id;}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
async function connect(token){gh=new GitHub(token);$('account-label').textContent='GitHub connected';$('logout').hidden=false;setStatus('リポジトリを取得しています…');await loadRepos();}
async function loadRepos(){repos=await gh.repos();renderRepos();show('picker');}
function renderRepos(){
 const q=$('repo-search').value.trim().toLowerCase();
 const list=repos.filter(r=>(currentFilter==='all'||(currentFilter==='private'?r.private:!r.private))&&(!q||(r.full_name+' '+(r.description||'')).toLowerCase().includes(q)));
 $('repo-list').innerHTML=list.map((r,i)=>'<button class="repo-card" data-repo="'+esc(r.full_name)+'"><span class="repo-icon">⌘</span><span class="repo-main"><strong>'+esc(r.name)+'</strong><small>'+esc(r.owner.login)+' · '+esc(r.description||'説明なし')+'</small></span><span class="visibility '+(r.private?'private':'public')+'">'+(r.private?'PRIVATE':'PUBLIC')+'</span><span class="repo-arrow">→</span></button>').join('');
 $('repo-empty').hidden=list.length>0;
}
function categorize(path){
 const p=path.toLowerCase();
 if(/resume|履歴書|職務経歴書|cv/.test(p))return '書類';
 if(/entry.?sheet|\bes\b|エントリーシート|志望動機|自己pr/.test(p))return 'ES・応募書類';
 if(/interview|面接|質問|逆質問/.test(p))return '面接';
 if(/company|企業|会社|応募先/.test(p))return '企業情報';
 if(/schedule|calendar|予定|日程|deadline|締切/.test(p))return '予定・締切';
 if(/task|todo|タスク/.test(p))return 'タスク';
 if(/event|説明会|インターン/.test(p))return '説明会・インターン';
 return 'その他';
}
function iconFor(path){const ext=path.split('.').pop().toLowerCase();return ({md:'▤',mdx:'▤',pdf:'▧',json:'{}',csv:'▦',txt:'≡',docx:'▧',xlsx:'▦'})[ext]||'·';}
async function openRepo(name){
 selected=repos.find(r=>r.full_name===name);if(!selected)return;
 show('workspace');$('repo-title').textContent=selected.name;$('repo-meta').textContent=selected.full_name+' · '+(selected.private?'Private':'Public');
 $('tree').innerHTML='<div class="loading">ファイル構造を読み込んでいます…</div>';$('insights').innerHTML='<div class="loading">解析中…</div>';
 try{
  const result=await gh.tree(selected);files=result.tree;
  $('file-count').textContent=files.length+' files';renderTree();renderInsights();
 }catch(e){$('tree').innerHTML='<p class="error">'+esc(e.message)+'</p>';$('insights').innerHTML='<p class="error">解析できませんでした。</p>';}
}
function renderTree(){
 const sorted=[...files].sort((a,b)=>a.path.localeCompare(b.path));
 $('tree').innerHTML=sorted.map(f=>'<button class="file-row" data-path="'+esc(f.path)+'" title="'+esc(f.path)+'"><span>'+iconFor(f.path)+'</span><span>'+esc(f.path)+'</span><small>'+formatSize(f.size)+'</small></button>').join('');
}
function formatSize(n){if(!n)return '';return n<1024?n+' B':(n/1024).toFixed(1)+' KB';}
function renderInsights(){
 const groups={};for(const f of files){const c=categorize(f.path);groups[c]=(groups[c]||0)+1;}
 const categories=Object.entries(groups).sort((a,b)=>b[1]-a[1]);
 $('summary-grid').innerHTML=[['FILES',files.length,'登録ファイル'],['CATEGORIES',categories.length,'情報カテゴリ'],['BRANCH',selected.default_branch||'main','既定ブランチ']].map(x=>'<article class="metric"><small>'+x[0]+'</small><strong>'+x[1]+'</strong><span>'+x[2]+'</span></article>').join('');
 $('insights').innerHTML='<p class="insight-intro">既存のファイル名とフォルダ構成から、情報を分類しました。内容は変更していません。</p><div class="category-list">'+(categories.length?categories.map(([name,count])=>'<div class="category-item"><span>'+esc(name)+'</span><strong>'+count+'</strong></div>').join(''):'<p>ファイルが見つかりません。</p>')+'</div><div class="suggestion"><strong>次のステップ</strong><p>左のファイル一覧から内容を確認できます。分類はファイル名を基準にした初期推定です。</p></div>';
}
async function openFile(path){
 const f=files.find(x=>x.path===path);if(!f)return;
 $('file-view').hidden=false;$('file-view').innerHTML='<div class="file-view-head"><strong>'+esc(path)+'</strong><button id="close-file" class="quiet">閉じる</button></div><p class="loading">読み込み中…</p>';
 $('close-file').onclick=()=>{$('file-view').hidden=true;};
 try{
  if(f.size>500000){$('file-view').innerHTML+='<p>ファイルが大きいためプレビューを省略しました。</p>';return;}
  const content=await gh.file(selected,path,f.sha);
  const ext=path.split('.').pop().toLowerCase();
  if(['png','jpg','jpeg','gif','webp','zip','docx','xlsx'].includes(ext)){$('file-view').innerHTML='<div class="file-view-head"><strong>'+esc(path)+'</strong><button id="close-file" class="quiet">閉じる</button></div><p>この形式のプレビューには対応していません。</p>';}
  else $('file-view').innerHTML='<div class="file-view-head"><strong>'+esc(path)+'</strong><button id="close-file" class="quiet">閉じる</button></div><pre class="code-preview">'+esc(content)+'</pre>';
  $('close-file').onclick=()=>{$('file-view').hidden=true;};
 }catch(e){$('file-view').innerHTML='<p class="error">'+esc(e.message)+'</p>';}
}
$('oauth').onclick=async()=>{try{await initAuth();await startOAuth();}catch(e){setStatus(e.message);}};
$('pat-form').onsubmit=async e=>{e.preventDefault();try{await connect($('pat').value.trim());$('pat').value='';}catch(err){setStatus(err.message);}};
$('refresh').onclick=async()=>{try{await loadRepos();}catch(e){setStatus(e.message);}};
$('repo-search').oninput=renderRepos;
document.querySelectorAll('.filter').forEach(b=>b.onclick=()=>{currentFilter=b.dataset.filter;document.querySelectorAll('.filter').forEach(x=>x.classList.toggle('active',x===b));renderRepos();});
$('repo-list').onclick=e=>{const b=e.target.closest('[data-repo]');if(b)openRepo(b.dataset.repo);};
$('tree').onclick=e=>{const b=e.target.closest('[data-path]');if(b)openFile(b.dataset.path);};
$('change-repo').onclick=()=>show('picker');$('rescan').onclick=()=>openRepo(selected.full_name);
$('logout').onclick=()=>{gh=null;repos=[];selected=null;$('account-label').textContent='';$('logout').hidden=true;show('welcome');setStatus('切断しました。');};
try{await initAuth();const auth=await finishOAuth();if(auth)await connect(auth.token);}catch(e){setStatus(e.message);}
