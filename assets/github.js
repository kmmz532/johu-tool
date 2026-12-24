const API='https://api.github.com';
export class GitHub {
  constructor(token){this.token=token;}
  async request(path,options={}){
    const res=await fetch(API+path,{method:options.method||'GET',headers:{Authorization:'Bearer '+this.token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(options.body?{'Content-Type':'application/json'}:{})},body:options.body?JSON.stringify(options.body):undefined,cache:'no-store',redirect:'error'});
    if(!res.ok){
      let detail='';try{detail=(await res.json()).message||'';}catch{}
      const message=res.status===401?'GitHubの認証情報が無効または失効しています。再ログインしてください。':res.status===403?'GitHubへのアクセスが拒否されました。権限またはAPI利用制限を確認してください。':'GitHub API '+res.status+(detail?': '+detail:'');
      const error=Error(message);error.status=res.status;throw error;
    }
    return res.json();
  }
  async repos(){
    const all=[];
    for(let page=1;page<=100;page++){const batch=await this.request('/user/repos?affiliation=owner,collaborator,organization_member&visibility=all&sort=updated&per_page=100&page='+page);all.push(...batch);if(batch.length<100)break;}
    return all;
  }
  async tree(repo){
    const branch=await this.request('/repos/'+repo.full_name+'/branches/'+encodeURIComponent(repo.default_branch||'main'));
    const result=await this.request('/repos/'+repo.full_name+'/git/trees/'+branch.commit.sha+'?recursive=1');
    if(result.truncated) throw Error('ファイル数が多いためGit Treeが省略されました。フォルダ単位で再解析する必要があります。');
    return {branch:branch.name,sha:branch.commit.sha,tree:result.tree.filter(x=>x.type==='blob').map(x=>({path:x.path,sha:x.sha,size:x.size}))};
  }
  async blobBytes(repo,sha){
    const data=await this.request('/repos/'+repo.full_name+'/git/blobs/'+sha);
    if(data.encoding!=='base64')throw Error('未対応のバイナリ形式です');
    const binary=atob(data.content.replace(/\s/g,''));
    return Uint8Array.from(binary,c=>c.charCodeAt(0));
  }
  async file(repo,path,sha){
    const data=await this.request('/repos/'+repo.full_name+'/git/blobs/'+sha);
    if(data.encoding!=='base64')throw Error('未対応のファイル形式です');
    const binary=atob(data.content.replace(/\s/g,''));
    const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  }
}