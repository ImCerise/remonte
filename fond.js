const $=s=>document.querySelector(s);
const API='https://generativelanguage.googleapis.com/v1beta/';
const PROMPT="You are a product photo retoucher for second-hand resale listings. Image 1 is a reference SCENE (wall, light, decor, staging). Image 2 is the real ARTICLE to sell. Produce one realistic portrait photo of the article from image 2 placed in the scene of image 1: same kind of setting, wall, decor and warm soft natural light. If the article is a garment, stage it the same way as in image 1 (hanging on a wooden hanger from the branch). Otherwise place it naturally in the scene. IGNORE any garment or object that is the subject of image 1: only reuse the setting. The article MUST stay strictly identical to image 2: same shape, size proportions, color, pattern, fabric, texture, buttons, zips, labels, logos, stitching, and also its real defects (stains, holes, wear, pilling). Do not redraw, restyle, clean, add or remove anything on the article. You may only improve its brightness, exposure and light so it looks well lit. No text, no watermark, no people.";
let fonds=[],sel=null,files=[];
const key=()=>localStorage.getItem('remonte_key')||'';
$('#model').value=localStorage.getItem('remonte_imgmodel')||'gemini-2.5-flash-image';
$('#model').onchange=()=>localStorage.setItem('remonte_imgmodel',$('#model').value.trim());
if(!key())$('#noKey').hidden=false;

function db(mode,fn){return new Promise((ok,ko)=>{const o=indexedDB.open('remonte_fonds',1);o.onupgradeneeded=()=>o.result.createObjectStore('f',{keyPath:'id'});o.onerror=()=>ko(o.error);o.onsuccess=()=>{const t=o.result.transaction('f',mode),r=fn(t.objectStore('f'));t.oncomplete=()=>ok(r&&r.result);t.onerror=()=>ko(t.error)}})}
async function shrink(blob,max,q){const b=await createImageBitmap(blob);const r=Math.min(1,max/Math.max(b.width,b.height));const c=document.createElement('canvas');c.width=Math.round(b.width*r);c.height=Math.round(b.height*r);c.getContext('2d').drawImage(b,0,0,c.width,c.height);return new Promise(res=>c.toBlob(res,'image/jpeg',q))}
const b64=blob=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(String(f.result).split(',')[1]);f.readAsDataURL(blob)});

async function loadFonds(){
  fonds=(await db('readonly',s=>s.getAll())||[]).sort((a,b)=>a.id-b.id);
  if(!fonds.find(f=>f.id===sel))sel=fonds.length?+(localStorage.getItem('remonte_fond_sel'))||fonds[0].id:null;
  if(!fonds.find(f=>f.id===sel)&&fonds.length)sel=fonds[0].id;
  const box=$('#fonds');box.textContent='';
  fonds.forEach(f=>{const d=document.createElement('button');d.className='fd'+(f.id===sel?' on':'');d.style.backgroundImage='url('+URL.createObjectURL(f.blob)+')';d.onclick=()=>{sel=f.id;localStorage.setItem('remonte_fond_sel',f.id);loadFonds()};box.append(d)});
  const a=document.createElement('button');a.className='fd add';a.textContent='+ Ajouter un fond';a.onclick=()=>$('#addFd').click();box.append(a);
  $('#delFd').hidden=!fonds.length;upd();
}
$('#addFd').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const blob=await shrink(f,1280,.85);const id=Date.now();await db('readwrite',s=>s.put({id,blob}));sel=id;localStorage.setItem('remonte_fond_sel',id);loadFonds()}catch(x){note('Image illisible : '+x.message,1)}};
$('#delFd').onclick=async()=>{if(sel&&confirm('Supprimer ce fond ?')){await db('readwrite',s=>s.delete(sel));sel=null;loadFonds()}};
$('#pickBtn').onclick=()=>$('#pick').click();
$('#pick').onchange=e=>{files=[...e.target.files];e.target.value='';$('#picked').textContent=files.length?files.length+' photo'+(files.length>1?'s':''):'';upd()};
function upd(){$('#go').disabled=!(sel&&files.length&&key())}
function note(t,err){$('#msg').innerHTML='<div class="msg'+(err?' err':'')+'"></div>';$('#msg').firstChild.textContent=t}

$('#listM').onclick=async()=>{
  const m=$('#mmsg');m.textContent='Recherche…';
  try{const r=await fetch(API+'models?pageSize=200',{headers:{'x-goog-api-key':key()}});const j=await r.json();
    if(!r.ok)throw new Error(j.error&&j.error.message||r.status);
    const l=(j.models||[]).filter(x=>/image/i.test(x.name)&&(x.supportedGenerationMethods||[]).includes('generateContent')).map(x=>x.name.replace('models/',''));
    $('#models').innerHTML=l.map(n=>'<option value="'+n+'">').join('');
    m.textContent=l.length?l.length+' modèle(s) : '+l.join(', ')+'. Efface le champ et choisis-en un dans la liste.':'Aucun modèle image disponible pour cette clé.';
    if(l.length&&!l.includes($('#model').value)){$('#model').value=l[0];localStorage.setItem('remonte_imgmodel',l[0])}
  }catch(x){m.textContent='Erreur : '+x.message}};

async function gen(fondBlob,artBlob,extra,withMods){
  const model=($('#model').value||'').trim();
  const body={contents:[{parts:[{text:PROMPT+(extra?'\nSeller note: '+extra:'')},{text:'Image 1, scene reference:'},{inlineData:{mimeType:'image/jpeg',data:await b64(fondBlob)}},{text:'Image 2, the article that must stay identical:'},{inlineData:{mimeType:'image/jpeg',data:await b64(artBlob)}}]}],generationConfig:{temperature:.4}};
  if(withMods)body.generationConfig.responseModalities=['TEXT','IMAGE'];
  const r=await fetch(API+'models/'+encodeURIComponent(model)+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key()},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));
  if(!r.ok){const msg=j.error&&j.error.message||('HTTP '+r.status);if(withMods&&r.status===400)return gen(fondBlob,artBlob,extra,false);throw new Error(msg)}
  const parts=(j.candidates&&j.candidates[0]&&j.candidates[0].content&&j.candidates[0].content.parts)||[];
  const im=parts.find(p=>p.inlineData||p.inline_data);
  if(!im){const t=parts.map(p=>p.text||'').join(' ').trim();const br=j.promptFeedback&&j.promptFeedback.blockReason;throw new Error(br?'Bloqué : '+br:(t||'Aucune image renvoyée ('+(j.candidates&&j.candidates[0]&&j.candidates[0].finishReason||'?')+')'))}
  const d=im.inlineData||im.inline_data;
  return fetch('data:'+(d.mimeType||d.mime_type||'image/png')+';base64,'+d.data).then(x=>x.blob());
}
async function share(blob,name){const f=new File([blob],name,{type:blob.type});
  if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});return}catch(e){if(e.name==='AbortError')return}}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click()}

function card(file){
  const c=document.createElement('div');c.className='res';
  const o=document.createElement('img');o.className='o';o.src=URL.createObjectURL(file);
  const right=document.createElement('div');c.append(o,right);$('#results').append(c);
  return{c,right,file}
}
async function run(it,fondBlob,extra){
  it.right.innerHTML='<div class="st">Génération en cours… (10 à 40 s)</div>';
  try{
    const art=await shrink(it.file,1280,.85);
    const out=await gen(fondBlob,art,extra,true);
    it.right.textContent='';
    const img=document.createElement('img');img.className='r';img.src=URL.createObjectURL(out);
    const acts=document.createElement('div');acts.className='acts';
    const s=document.createElement('button');s.className='ghost';s.textContent='Enregistrer / Partager';s.onclick=()=>share(out,'fond_'+Date.now()+'.png');
    const g=document.createElement('button');g.className='ghost';g.textContent='Régénérer';g.onclick=()=>run(it,fondBlob,extra);
    acts.append(s,g);it.right.append(img,acts);
  }catch(x){
    it.right.innerHTML='<div class="st"></div>';it.right.firstChild.textContent='Erreur : '+x.message;
    const g=document.createElement('button');g.className='ghost';g.textContent='Réessayer';g.onclick=()=>run(it,fondBlob,extra);it.right.append(g);
  }
}
$('#go').onclick=async()=>{
  const f=fonds.find(x=>x.id===sel);if(!f||!files.length)return;
  $('#go').disabled=true;$('#msg').textContent='';$('#results').textContent='';
  const extra=$('#extra').value.trim();
  const items=files.map(card);
  for(const it of items)await run(it,f.blob,extra);
  files=[];$('#picked').textContent='';upd();
};
loadFonds();
