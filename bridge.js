/* Pont Supabase : remplace claude.use('db'|'downloads'|'user') de l'artefact */
(function(){
  const CFG=window.CAISSE_CONFIG;const TK='pp_token';
  const get=()=>{try{return localStorage.getItem(TK)}catch(e){return null}};
  const put=v=>{try{v?localStorage.setItem(TK,v):localStorage.removeItem(TK)}catch(e){}};
  async function rpc(fn,body){
    const r=await fetch(CFG.url+'/rest/v1/rpc/'+fn,{method:'POST',headers:{'apikey':CFG.anon,'Authorization':'Bearer '+CFG.anon,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const t=await r.text();let j=null;try{j=t?JSON.parse(t):null}catch(e){}
    if(!r.ok){const m=(j&&j.message)||t;if(/auth/.test(m)&&fn!=='caisse_login'){put(null);try{localStorage.setItem('pp_session','null')}catch(e){};location.reload()}throw new Error(m)}
    return j;
  }
  const B=window.CAISSE_BRIDGE={token:get,lastError:'',
    async login(role,code){B.lastError='';const v=document.getElementById('lgName')?.value||null;
      try{const r=await rpc('caisse_login',{p_role:role,p_code:code,p_vendeur:v});
        if(!r){B.lastError='Code incorrect.';return false}if(r.error){B.lastError=r.error;return false}
        put(r.token);tick(true);return true}catch(e){B.lastError='Pas de connexion internet.';return false}},
    async setCodes(codes){try{return !!await rpc('caisse_set_codes',{p_token:get(),p_codes:codes})}catch(e){return false}},
    logout(){const t=get();put(null);if(t)rpc('caisse_logout',{p_token:t}).catch(()=>{})}
  };
  /* abonnements regroupés : un seul appel toutes les 3 s */
  const subs=new Set();let busy=false,timer=null;
  async function tick(force){
    if(busy)return;if(!get()||!subs.size)return;if(document.hidden&&!force)return;
    busy=true;const list=[...subs];
    try{const res=await rpc('caisse_pull',{p_token:get(),q:list.map(s=>s.q)});
      list.forEach((s,i)=>{const rows=res[i]||[];const sig=JSON.stringify(rows);if(sig===s.sig)return;s.sig=sig;try{s.emit(rows)}catch(e){console.error(e)}});
      B.online=true}
    catch(e){B.online=false;list.forEach(s=>{if(!s.sig&&s.err)s.err(e)})}
    finally{busy=false}
  }
  setInterval(tick,3000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick(true)});
  function sub(q,emit,err){const s={q,emit,err,sig:null};subs.add(s);setTimeout(()=>tick(true),0);return()=>subs.delete(s)}
  const snapDocs=rows=>({docs:rows.map(r=>({id:r.id,data:()=>r.data})),empty:!rows.length,size:rows.length});
  function docRef(coll,id){
    return {id,
      onSnapshot(cb,err){
        if(coll==='config'&&id==='acces'){setTimeout(()=>cb({exists:true,id,data:()=>({frejus:'*',straph:'*',admin:'*'})}),0);return()=>{}}
        return sub({coll,id},rows=>cb({exists:!!rows[0],id,data:()=>rows[0]?.data}),err)},
      async get(){const r=await rpc('caisse_pull',{p_token:get(),q:[{coll,id}]});const x=(r[0]||[])[0];return {exists:!!x,id,data:()=>x?.data}},
      async set(data){await rpc('caisse_write',{p_token:get(),p_op:'set',p_coll:coll,p_id:id,p_data:data});tick(true)},
      async update(data){await rpc('caisse_write',{p_token:get(),p_op:'update',p_coll:coll,p_id:id,p_data:data});tick(true)}};
  }
  function coll(c,filter){
    return {doc:id=>docRef(c,id),
      where(field,op,value){return coll(c,{field,value})},
      onSnapshot(cb,err){return sub({coll:c,...(filter||{})},rows=>cb(snapDocs(rows)),err)},
      async get(){const r=await rpc('caisse_pull',{p_token:get(),q:[{coll:c,...(filter||{})}]});return snapDocs(r[0]||[])}};
  }
  const db={doc(path){const [c,id]=path.split('/');return docRef(c,id)},collection:c=>coll(c)};
  const downloads={async save({filename,data}){const b=data instanceof Blob?data:new Blob([data],{type:/\.csv$/i.test(filename)?'text/csv;charset=utf-8':'application/octet-stream'});
    const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=filename;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000)}};
  const user={async isOwner(){return false},async id(){return null}};
  window.caisseMail=async(saleId,to)=>{try{const r=await fetch(CFG.url+'/functions/v1/caisse-mail',{method:'POST',headers:{'apikey':CFG.anon,'Authorization':'Bearer '+CFG.anon,'Content-Type':'application/json'},body:JSON.stringify({token:get(),saleId,to})});
    const j=await r.json().catch(()=>({}));return r.ok&&j.ok?{ok:true}:{error:j.error||('Erreur '+r.status)}}catch(e){return {error:'Pas de connexion internet.'}}};
  window.claude={use:async n=>n==='db'?db:n==='downloads'?downloads:n==='user'?user:null};
  if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
})();
