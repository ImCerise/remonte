const $=s=>document.querySelector(s);
const API='https://generativelanguage.googleapis.com/v1beta/';
const PROMPT="Edit image 1, a real photo of an article for sale. Replace ONLY the background (wall, floor, surroundings) so that it matches the mood of the reference scene in image 2: warm beige plaster wall, soft sunlight, gentle leaf and window shadows. Keep everything else of image 1 exactly as it is: the article, its hanger and the branch it hangs from, its pose and the way it hangs, the framing, the zoom level, the crop, the camera angle, the position and the size of the article in the frame. Do NOT zoom out, do NOT recompose, do NOT redraw the article. Close-up photos stay close-ups: show only the part of the scene that fits in the original frame (wall, light, shadows). Add the basket, the plant or the wooden floor only if the original framing shows the lower part of the room. The article must stay faithful to image 1: exact same color (never grayer, cooler, more saturated or warmer: keep its true tone), same knit or fabric texture, buttons, stitching, pockets, collar, labels with their exact text and logo, and any real defect. You may make the light on the article slightly brighter and softer, without changing its color. Ignore the garment shown in image 2: use image 2 only for the background atmosphere. Same aspect ratio and orientation as image 1. No added text, no watermark, no people.";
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

const RATIOS=[['1:1',1],['2:3',2/3],['3:2',3/2],['3:4',3/4],['4:3',4/3],['4:5',4/5],['5:4',5/4],['9:16',9/16],['16:9',16/9]];
async function ratioOf(blob){const b=await createImageBitmap(blob);const r=b.width/b.height;return RATIOS.reduce((m,x)=>Math.abs(x[1]-r)<Math.abs(m[1]-r)?x:m)[0]}
async function gen(fondBlob,artBlob,extra,level){
  level=level||0;
  const model=($('#model').value||'').trim();
  const body={contents:[{parts:[{text:PROMPT+(extra?'\nSeller note: '+extra:'')},{text:'Image 1, the photo to edit:'},{inlineData:{mimeType:'image/jpeg',data:await b64(artBlob)}},{text:'Image 2, background reference only:'},{inlineData:{mimeType:'image/jpeg',data:await b64(fondBlob)}}]}],generationConfig:{temperature:.3}};
  if(level<2)body.generationConfig.responseModalities=['TEXT','IMAGE'];
  if(level<1)body.generationConfig.imageConfig={aspectRatio:await ratioOf(artBlob)};
  const r=await fetch(API+'models/'+encodeURIComponent(model)+':generateContent',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key()},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));
  if(!r.ok){const msg=j.error&&j.error.message||('HTTP '+r.status);if(level<2&&r.status===400)return gen(fondBlob,artBlob,extra,level+1);throw new Error(msg)}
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
    const out=await gen(fondBlob,art,extra,0);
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
