// Generate the complete static converter catalog from one format registry.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const config=require('./converter-pages.json');
function routesFor(config){
 const entries=Object.entries(config.formats);
 return entries.flatMap(([from,src])=>entries.filter(([to])=>to!==from).map(([to,dst])=>{
  const slug=from+"-to-"+to;
  return {from,to,src,dst,slug,edge:dst.edge,note:config.overrides[slug]||src.inputNote+" "+dst.outputNote};
 }));
}
function generate(html,config,extraPages={},sources={}){
 html=html.replace(/<!-- shared-head:start -->[\s\S]*?<!-- shared-head:end -->\n?/g,'');
 const esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
 const routes=routesFor(config);
 const canonical=url=>`<link rel="canonical" href="${esc(url)}">`;
 const link=(r,prefix)=>`<a href="${prefix}${r.slug}/">${esc(r.src.label)} → ${esc(r.dst.label)}</a>`;
 const crumbs=(prefix,title)=>`<nav class="breadcrumbs" aria-label="パンくずリスト"><ol><li><a href="${prefix}">RasterRelay</a></li><li>${title?'<a href="../">変換ツール</a>':'<span aria-current="page">変換ツール</span>'}</li>${title?`<li aria-current="page">${esc(title)}</li>`:""}</ol></nav>`;
 const marker=/<!-- converter-links:start -->[\s\S]*?<!-- converter-links:end -->/;
 const root=html.replace(marker,'<!-- converter-links:start --><nav class="converter-links" aria-label="変換ツール"><a href="./convert/">すべての変換ツール</a> <a href="./gif-maker/">GIFアニメーション作成</a> <a href="./gif-splitter/">GIF分解</a></nav><!-- converter-links:end -->').replace(/<link rel="canonical" href="[^"]*">/,canonical(config.base));
 const aside=root.match(/<aside class="panel settings"[\s\S]*?<\/aside>/)?.[0];
 const controls=aside?.match(/<small id="format-warning"[\s\S]*?(?=<\/aside>)/)?.[0];
 if(!aside||!controls)throw new Error('Conversion action template not found');
 const actions=controls.replace('</fieldset>','');
 const pages=Object.fromEntries(routes.map(r=>{
  const title=r.src.label+" to "+r.dst.label;
  const related=routes.filter(x=>x.from===r.from&&x.to!==r.to);
  const reverse=routes.find(x=>x.from===r.to&&x.to===r.from);
  const links=`<!-- converter-links:start --><nav class="converter-links" aria-label="関連する変換"><a href="../../">画像の詳細加工</a><details><summary>関連する変換</summary><div class="converter-grid">${[reverse,...related].map(x=>link(x,"../")).join("")}</div></details></nav><!-- converter-links:end -->`;
  const lossy=['jpg','webp','avif'].includes(r.to);
  const sizeHelp=r.to==="ico"?"長辺256px以下。元画像より拡大しない。":"指定した長辺以下に縮小する。元画像より拡大しない。";
  const options=`<fieldset id="settings" class="simple-options"><legend class="sr-only">変換オプション</legend><details id="advanced"><summary>オプション</summary><div class="field-heading"><label for="edge">長辺の上限 (px)</label><button type="button" class="help-chip" popovertarget="help-edge" aria-label="長辺の上限のヘルプ"><span aria-hidden="true">?</span></button><div id="help-edge" class="help-popover" popover="auto">${sizeHelp}</div></div><input id="edge" type="number" min="1" max="${r.edge}" step="1" value="${r.edge}" required>${lossy?'<div id="quality-field"><div class="field-heading"><label for="quality">画質 <output id="quality-value" for="quality">85%</output></label><button type="button" class="help-chip" popovertarget="help-quality" aria-label="画質のヘルプ"><span aria-hidden="true">?</span></button><div id="help-quality" class="help-popover" popover="auto">高くするほど画質を維持しやすいが、容量が増える場合がある。</div></div><input id="quality" type="range" min="10" max="100" value="85"></div>':""}</details></fieldset>`;
  let page=root.replace('<title>RasterRelay — 画像一括加工</title>',`<title>${title} — 無料画像変換 | RasterRelay</title>`)
   .replace(/<meta name="description" content="[^"]*">/,`<meta name="description" content="${esc(title+"： "+r.note+" ブラウザ内で一括変換。登録不要。")}">`)
   .replace(canonical(config.base),canonical(config.base+"convert/"+r.slug+"/"))
   .replace('<h1>RasterRelay</h1>',`<h1>${title}</h1>`)
   .replace('<main>',`<main>${crumbs("../../",title)}`)
   .replace('<body>',`<body class="simple-converter" data-source-mime="${esc(r.src.mime)}" data-source-accept="${esc(r.src.accept)}" data-source-ext="${esc(r.src.extensions.join(","))}" data-output-mime="${esc(r.dst.mime)}">`)
   .replace('画像の一括リサイズ・圧縮・形式変換を行う。',esc(r.note)+" ")
   .replace(/<input id="files"[^>]+>/,`<input id="files" type="file" multiple accept="${esc(r.src.accept)}">`)
   .replace('＋ 画像を追加',`＋ ${r.src.label}を追加`)
   .replace(/(id="help-files"[^>]*>)[^<]*/,`$1${esc(r.src.label+"画像を複数選択・ドロップ・貼り付けで追加できる。最大50枚、1枚20 MB、合計100 MB。"+r.src.inputNote)}`)
   .replace('</ul>\n</section>\n'+aside,`</ul>\n${options}\n${actions.replace('disabled>加工する</button>',`disabled>${r.dst.label}に変換</button>`)}\n</section>`)
   .replace(/<div class="metrics" id="metrics"[\s\S]*?<\/div><\/div>\n/,"")
   .replace('<h2 id="results-title">加工結果</h2>','<h2 id="results-title">変換結果</h2>')
   .replace(marker,links)
   .replaceAll('href="./assets/','href="../../assets/').replaceAll('src="./app.js','src="../../app.js');
  if(page.includes('<aside class="panel settings"')||page.includes('id="format"')||!page.includes('class="simple-options"'))throw new Error('Dedicated template was not simplified: '+r.slug);
  return ["convert/"+r.slug+"/index.html",page];
 }));
 const style=root.match(/<link rel="stylesheet" href="([^"]+)">/)[1].replace("./","../");
 const catalog=`<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="description" content="RasterRelayの画像変換ツール一覧。${routes.length}種類の変換から選べる。">${canonical(config.base+"convert/")}<title>画像変換ツール一覧 | RasterRelay</title><link rel="stylesheet" href="${style}"></head>
<body><header><div class="header-inner"><h1>変換ツール</h1></div></header><main>${crumbs("../","")}<p class="catalog-count">${routes.length}種類</p><div class="catalog-jump" aria-label="入力形式">${Object.entries(config.formats).map(([id,fmt])=>`<a href="#${id}">${fmt.label}</a>`).join("")}</div><nav class="converter-links" aria-label="GIFツール"><a href="../gif-maker/">GIFアニメーション作成</a> <a href="../gif-splitter/">GIF分解</a></nav><div class="catalog-grid">${Object.entries(config.formats).map(([id,fmt])=>`<section class="panel" id="${id}"><h2>${fmt.label}から変換</h2><div class="converter-grid">${routes.filter(r=>r.from===id).map(r=>link(r,"./")).join("")}</div></section>`).join("")}</div></main></body></html>\n`;
 const sitemap='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+[config.base,config.base+"convert/",config.base+"gif-maker/",config.base+"gif-splitter/",...routes.map(r=>config.base+"convert/"+r.slug+"/")].map(u=>`  <url><loc>${esc(u)}</loc></url>`).join("\n")+'\n</urlset>\n';
 const files={"index.html":root,"convert/index.html":catalog,...pages,...extraPages,"sitemap.xml":sitemap};
 for(const name of Object.keys(files))if(name.endsWith("index.html"))files[name]=decorate(files[name],config,name);
 const version=releaseVersion(files,sources);
 for(const name of Object.keys(files))files[name]=versionRefs(files[name],version).replaceAll('__RASTERRELAY_RELEASE__',version);
 for(const [name,content] of Object.entries(sources))if(/\.(?:js|css|html)$/.test(name)&&versionRefs(content,'__REV__')!==content)files[name]=versionRefs(content,version);
 files["assets/pwa-release.js"]=releaseManifest(files,version);
 return files;
}
function decorate(html,config,name){
 html=html.replace(/<!-- shared-head:start -->[\s\S]*?<!-- shared-head:end -->\n?/g,'');
 const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const decode=s=>s.replace(/&(amp|quot|lt|gt);/g,(_,x)=>({amp:'&',quot:'"',lt:'<',gt:'>'}[x]));
 const prefix='../'.repeat(name.split('/').length-1)||'./';
 const url=html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
 const title=decode(html.match(/<title>([^<]+)<\/title>/)[1]);
 const description=decode(html.match(/<meta name="description" content="([^"]+)"/)[1]);
 if(!url)throw new Error('No canonical: '+name);
 const image=config.base+'assets/ogp.png';
 const list=[{name:'RasterRelay',url:config.base}];
 if(name.startsWith('convert/'))list.push({name:'変換ツール',url:config.base+'convert/'});
 if(name!=='index.html'&&name!=='convert/index.html')list.push({name:title.split(' | ')[0].replace(' — 無料画像変換',''),url});
 const graph=[];
 if(name==='index.html')graph.push({'@type':'WebApplication',name:'RasterRelay',url,description,applicationCategory:'MultimediaApplication',operatingSystem:'Any',isAccessibleForFree:true,offers:{'@type':'Offer',price:0,priceCurrency:'JPY'},image});
 if(list.length>1)graph.push({'@type':'BreadcrumbList',itemListElement:list.map((x,i)=>({'@type':'ListItem',position:i+1,name:x.name,item:x.url}))});
 const structured=graph.length?'<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':graph}).replaceAll('<','\\u003c')+'</script>':'';
 const meta=(property,content)=>'<meta property="'+property+'" content="'+esc(content)+'">';
 const twitter=(name,content)=>'<meta name="'+name+'" content="'+esc(content)+'">';
 const common=['<meta name="rasterrelay-release" content="__RASTERRELAY_RELEASE__">','<link rel="icon" href="'+prefix+'assets/icon.svg" type="image/svg+xml">','<link rel="icon" href="'+prefix+'assets/icon-48.png" type="image/png" sizes="48x48">','<link rel="apple-touch-icon" href="'+prefix+'assets/apple-touch-icon.png" sizes="180x180">','<link rel="manifest" href="'+prefix+'manifest.webmanifest">','<meta name="theme-color" content="#173354">',meta('og:type','website'),meta('og:site_name','RasterRelay'),meta('og:locale','ja_JP'),meta('og:title',title),meta('og:description',description),meta('og:url',url),meta('og:image',image),meta('og:image:type','image/png'),meta('og:image:width','1200'),meta('og:image:height','630'),meta('og:image:alt','RasterRelay — Image tools in your browser'),twitter('twitter:card','summary_large_image'),twitter('twitter:title',title),twitter('twitter:description',description),twitter('twitter:image',image),structured,'<script type="module" src="'+prefix+'assets/pwa.js?v=1"></script>'].filter(Boolean).join('\n');
 return html.replace('</head>','<!-- shared-head:start -->\n'+common+'\n<!-- shared-head:end -->\n</head>');
}
function versionRefs(text,version){
 return text.replace(/(\.(?:js|css)\?v=)[A-Za-z0-9_-]+(?=["'])/g,(_,prefix)=>prefix+version);
}
function releaseVersion(files,sources){
 let hash=2166136261;
 for(const [name,value] of Object.entries({...files,...sources}).sort(([a],[b])=>a<b?-1:a>b?1:0)){
  const data=name+'\0'+versionRefs(value,'__REV__')+'\0';
  for(let i=0;i<data.length;i++)hash=Math.imul(hash^data.charCodeAt(i),16777619)>>>0;
 }
 return hash.toString(16).padStart(8,'0');
}
function releaseManifest(files,version){
 const pages=Object.keys(files).filter(n=>n.endsWith('index.html')).map(n=>n.slice(0,-10));
 const core=['./','convert/','gif-maker/','gif-splitter/','offline.html','manifest.webmanifest','assets/icon.svg','assets/icon-48.png','assets/apple-touch-icon.png','assets/icon-192.png','assets/icon-512.png',...['assets/style.css','app.js','assets/help.js','assets/image.js','assets/codecs.js','assets/containers.js','assets/avif-worker.js','assets/gif-tools.js','assets/pwa.js'].map(n=>n+'?v='+version)];
 return 'const RELEASE='+JSON.stringify({version,pages,core})+';\n';
}

module.exports={routesFor,generate};
if(require.main===module){
 const outputArg=process.argv.indexOf('--output');
 const output=outputArg<0?root:path.resolve(root,process.argv[outputArg+1]);
 if(output!==root&&output!==path.join(root,'_site'))throw new Error('Use --output _site');
 const read=name=>fs.readFileSync(path.join(root,name),'utf8');
 const extras=Object.fromEntries(['gif-maker/index.html','gif-splitter/index.html'].map(n=>[n,read(n)]));
 const sources=Object.fromEntries(["app.js","assets/image.js","assets/gif-tools.js","assets/style.css","assets/codecs.js","assets/containers.js","assets/avif-worker.js","assets/help.js","assets/pwa.js","assets/icon.svg","sw.js","manifest.webmanifest","offline.html"].map(n=>[n,read(n)]));
 const crypto=require('node:crypto');
 for(const n of ["assets/icon-48.png","assets/apple-touch-icon.png","assets/icon-192.png","assets/icon-512.png","assets/ogp.png"]){
  const data=fs.readFileSync(path.join(root,n));
  sources[n]=crypto.createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
 }
 const files=generate(read('index.html'),config,extras,sources);
 let mismatch=false;
 if(output!==root&&!process.argv.includes('--check')){
  fs.rmSync(output,{recursive:true,force:true});fs.mkdirSync(output,{recursive:true});
  for(const name of ['assets','app.js','sw.js','manifest.webmanifest','offline.html','gif-maker','gif-splitter','CNAME','.nojekyll']){
   const src=path.join(root,name);if(fs.existsSync(src))fs.cpSync(src,path.join(output,name),{recursive:true});
  }
  fs.writeFileSync(path.join(output,'.nojekyll'),'');
 }
 for(const [name,content] of Object.entries(files)){
  const file=path.join(output,name);
  if(process.argv.includes('--check')){
   if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==content){console.error('Out of date: '+name);mismatch=true;}
  }else{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);}
 }
 const dir=path.join(output,'convert');
 if(fs.existsSync(dir))for(const item of fs.readdirSync(dir,{withFileTypes:true})){
  if(!item.isDirectory()||!/^\w+-to-\w+$/.test(item.name)||files['convert/'+item.name+'/index.html'])continue;
  if(process.argv.includes('--check')){console.error('Obsolete route: '+item.name);mismatch=true;}
  else {const file=path.join(dir,item.name,'index.html');if(fs.existsSync(file))fs.rmSync(file);if(!fs.readdirSync(path.join(dir,item.name)).length)fs.rmdirSync(path.join(dir,item.name));}
 }
 console.log(routesFor(config).length+' conversion routes');
 if(mismatch)process.exitCode=1;
}
