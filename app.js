const $=s=>document.querySelector(s);
const worker=new Worker("./worker.js?v=1",{type:"module"});
let ready=false,busy=false,headers=[],rows=[],selected=new Set(),expanded=new Set(),visible=[],sort=null,asc=true,pending=null,backups=[],nextId=1,exportName="",queue=[],batch=null;
const status=s=>$("#status").textContent=s;
const normalize=v=>String(v??"").toLocaleLowerCase("sv");
const format=v=>v==null?"":typeof v==="number"?v.toLocaleString("sv-SE",{maximumFractionDigits:8}):String(v);
function buttons(){ $("#open").disabled=!ready||busy;$("#export").disabled=!ready||busy||!filtered().length;$("#exportAll").disabled=!ready||busy||!rows.length; }
function filtered(){const q=normalize($("#filter").value);const result=rows.filter(r=>selected.has(r)&&(!q||r.some(v=>normalize(v).includes(q)||normalize(format(v)).includes(q))));if(sort!==null)result.sort((a,b)=>{const x=a[sort],y=b[sort];if(x==null)return y==null?0:1;if(y==null)return -1;return (typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),"sv",{numeric:true}))*(asc?1:-1)});return result}
const SOURCE=26;
function examGroups(items){
  const groups=new Map();
  for(const r of items){if(!groups.has(r[0]))groups.set(r[0],[]);groups.get(r[0]).push(r)}
  return groups;
}
function selectedExams(){return backups.flatMap(b=>[...examGroups(b.rows)].filter(([,items])=>items.some(r=>selected.has(r))).map(([n])=>n))}
function updateExamCount(){
  const total=backups.reduce((n,b)=>n+examGroups(b.rows).size,0);
  $("#examCount").textContent=backups.length+" PEX-filer · "+selectedExams().length+"/"+total+" undersökningar · "+selected.size+"/"+rows.length+" protokoll";
  $("#filename").textContent=backups.length===1?"1 PEX-fil inläst":backups.length?backups.length+" PEX-filer inlästa":"Ingen PEX-fil vald";
  $("#selectAll").disabled=!rows.length||selected.size===rows.length;
  $("#selectNone").disabled=!selected.size;
}
function uniqueName(value,except=null){
  const base=value.trim();if(!base)return null;
  let name=base,n=2;
  while(backups.some(b=>b!==except&&normalize(b.name)===normalize(name)))name=base+" ("+n+++ ")";
  return name;
}
function exams(){
  const nav=$("#exams"),q=normalize($("#search").value),scroll=nav.scrollTop;
  nav.replaceChildren();
  const syncs=[];
  function refresh(){for(const f of syncs)f();updateExamCount();render()}
  function branch(parent,key,title,items,forceOpen,room){
    const group=document.createElement("div"),line=document.createElement("div"),toggle=document.createElement("button"),label=document.createElement("label"),box=document.createElement("input"),caption=document.createElement("span"),count=document.createElement("small"),children=document.createElement("div");
    group.className=room?"exam-group backup-group":"exam-group";
    line.className="exam-line";toggle.className="exam-toggle";label.className="exam-choice";
    children.className="protocol-children";box.type="checkbox";caption.textContent=title;count.className="protocol-count";
    label.append(box,caption,count);line.append(toggle,label);group.append(line,children);parent.append(group);
    syncs.push(()=>{const n=items.filter(r=>selected.has(r)).length;box.checked=items.length>0&&n===items.length;box.indeterminate=n>0&&n<items.length;box.disabled=!items.length;count.textContent=n+"/"+items.length;label.classList.toggle("active",n>0)});
    function expansion(){const open=expanded.has(key)||forceOpen;children.hidden=!open;toggle.textContent=open?"▾":"▸";toggle.setAttribute("aria-expanded",String(open));toggle.setAttribute("aria-label",(open?"Dölj ":"Visa ")+title)}
    toggle.type="button";toggle.onclick=()=>{if(forceOpen)return;if(expanded.has(key))expanded.delete(key);else expanded.add(key);expansion()};
    box.onchange=()=>{for(const r of items){if(box.checked)selected.add(r);else selected.delete(r)}refresh()};
    expansion();return {group,line,children};
  }
  for(const b of backups){
    const roomMatch=normalize(b.name).includes(q)||normalize(b.filename).includes(q);
    const groups=[...examGroups(b.rows)].sort(([x],[y])=>x.localeCompare(y,"sv")).filter(([n,items])=>!q||roomMatch||normalize(n).includes(q)||items.some(r=>normalize(r[2]).includes(q)));
    if(q&&!roomMatch&&!groups.length)continue;
    const root=branch(nav,"b:"+b.id,b.name,b.rows,Boolean(q),true);
    root.line.title=b.filename;
    const actions=document.createElement("div");actions.className="backup-actions";
    const fileLabel=document.createElement("span");fileLabel.textContent=b.filename;fileLabel.title=b.filename;
    const rename=document.createElement("button");rename.textContent="Byt namn";rename.type="button";
    rename.onclick=()=>{if(busy)return;const value=prompt("Visningsnamn för "+b.filename,b.name);if(value===null)return;const n=uniqueName(value,b);if(!n)return;b.name=n;for(const r of b.rows)r[SOURCE]=n;exams();render()};
    const close=document.createElement("button");close.textContent="Ta bort";close.type="button";
    close.onclick=()=>{if(busy)return;if(!confirm("Ta bort PEX-filen "+b.name+" från arbetsytan? Originalfilen påverkas inte."))return;for(const r of b.rows)selected.delete(r);backups=backups.filter(x=>x!==b);rows=backups.flatMap(x=>x.rows);for(const k of [...expanded])if(k==="b:"+b.id||k.startsWith("e:"+b.id+":"))expanded.delete(k);exams();render();status("PEX-fil borttagen från arbetsytan: "+b.name)};
    actions.append(fileLabel,rename,close);root.children.append(actions);
    for(const [value,items] of groups){
      const node=branch(root.children,"e:"+b.id+":"+value,value,items,Boolean(q)&&!roomMatch,false);
      const duplicates=new Map();
      for(const r of items)duplicates.set(r[2],(duplicates.get(r[2])||0)+1);
      for(const r of items){
        const child=document.createElement("label"),box=document.createElement("input"),caption=document.createElement("span");
        child.className="protocol-choice";box.type="checkbox";
        caption.textContent=r[2]+(duplicates.get(r[2])>1?" · "+r[1]+" / "+r[3]+" (ID "+r[25]+")":"");
        child.title=r[1]+" · "+r[2]+" · ordning "+r[3];
        child.append(box,caption);node.children.append(child);
        syncs.push(()=>{box.checked=selected.has(r);child.classList.toggle("active",box.checked)});
        box.onchange=()=>{if(box.checked)selected.add(r);else selected.delete(r);refresh()};
      }
    }
  }
  for(const f of syncs)f();updateExamCount();nav.scrollTop=scroll;
}
$("#selectAll").onclick=()=>{selected=new Set(rows);exams();render()};
$("#selectNone").onclick=()=>{selected.clear();exams();render()};
function columnOrder(i){return i===2?-2:i===SOURCE?-1:i}
function choices(){const c=$("#choices");c.replaceChildren();headers.forEach((h,i)=>{const label=document.createElement("label"),box=document.createElement("input");box.type="checkbox";box.checked=visible.includes(i);box.disabled=i===2;if(i===2)label.title="Protokollnamnet visas alltid och är låst till vänster.";box.onchange=()=>{if(!box.checked&&i===2){box.checked=true;return}visible=box.checked?[...visible,i].sort((a,b)=>columnOrder(a)-columnOrder(b)):visible.filter(x=>x!==i);render()};label.append(box," "+h);c.append(label)})}
function render(){const data=filtered();$("#heading").textContent=selected.size===0?"Inga undersökningar valda":selected.size===rows.length?"Alla undersökningar":selectedExams().length===1?selectedExams()[0]:selectedExams().length+" valda undersökningar";$("#count").textContent=rows.length?data.length+" av "+rows.length+" protokollrader":"";const head=$("thead"),body=$("tbody");head.replaceChildren();body.replaceChildren();const tr=document.createElement("tr");for(const i of visible){const th=document.createElement("th"),b=document.createElement("button");b.textContent=headers[i]+(sort===i?(asc?" ↑":" ↓"):"");b.onclick=()=>{asc=sort===i?!asc:true;sort=i;render()};if(i===2)th.classList.add("fixed-protocol");th.append(b);tr.append(th)}head.append(tr);const frag=document.createDocumentFragment();for(const r of data){const tr=document.createElement("tr");for(const i of visible){const td=document.createElement("td");td.textContent=format(r[i]);if(i===2)td.classList.add("fixed-protocol");tr.append(td)}frag.append(tr)}body.append(frag);$("#empty").hidden=data.length>0;$("#empty").textContent=rows.length?(selected.size?"Inga matchande protokoll.":"Välj en eller flera undersökningar till vänster."):"Lägg till eller släpp PEX-filer (SQLite) här.";buttons()}
function loadFiles(files){
  if(!ready||busy||!files.length)return;
  queue=Array.from(files);
  batch={total:queue.length,loaded:0,errors:[],multiple:queue.length>1};
  if(!batch.multiple){
    const suggestion=queue[0].name.replace(/\.[^.]+$/,"");
    const answer=prompt("Namn på utrustningen eller PEX-filen (t.ex. S-KR1)",suggestion);
    if(answer===null){queue=[];batch=null;return}
    batch.singleName=answer.trim()||suggestion||queue[0].name;
  }
  busy=true;buttons();nextFile();
}
function finishBatch(){
  const result=batch;batch=null;pending=null;queue=[];busy=false;
  status(result.loaded+" av "+result.total+" PEX-filer inlästa."+ (result.errors.length?"\nKunde inte läsa:\n"+result.errors.join("\n"):"")+(result.loaded?"\nKontrollera parameterenheter mot originalsystemet.":""));
  buttons();
}
function fileFailed(message){
  if(!batch)return;
  batch.errors.push((pending?.filename||"PEX-fil")+": "+message);
  pending=null;nextFile();
}
async function nextFile(){
  if(!batch)return;
  if(!queue.length){finishBatch();return}
  const file=queue.shift(),suggestion=file.name.replace(/\.[^.]+$/,"")||file.name;
  pending={filename:file.name,name:uniqueName(batch.multiple?suggestion:batch.singleName)};
  status("Läser PEX-fil "+(batch.total-queue.length)+" av "+batch.total+": "+file.name+" lokalt…");
  try{
    if(!/\.(zip|sqlite|sqlite3|db3)$/i.test(file.name))throw Error("Filformatet stöds inte.");
    const buffer=await file.arrayBuffer();
    worker.postMessage({type:"file",name:file.name,buffer},[buffer]);
  }catch(e){fileFailed(String(e.message||e))}
}
worker.onmessage=({data})=>{
  if(data.type==="ready"){ready=true;status("Redo · lägg till PEX-filer")}
  else if(data.type==="loaded"){
    const result=data.result;
    if(!pending||result.headers.length!==SOURCE||(headers.length&&JSON.stringify(headers.slice(0,SOURCE))!==JSON.stringify(result.headers))){
      fileFailed("PEX-filens kolumner motsvarar inte det aktuella formatet.");return;
    }
    const first=!headers.length;
    headers=[...result.headers,"Utrustning"];
    const b={id:nextId++,name:pending.name,filename:pending.filename,rows:result.rows.map(r=>[...r,pending.name])};
    backups.push(b);rows=backups.flatMap(x=>x.rows);
    for(const r of b.rows)selected.add(r);
    expanded.add("b:"+b.id);
    if(first){visible=[2,SOURCE,0,7,9,10,11,12,13,17,18,24];sort=null;$("#search").value="";$("#filter").value=""}
    batch.loaded++;pending=null;choices();exams();render();nextFile();
  }else if(data.type==="exported"){
    const url=URL.createObjectURL(new Blob([data.buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
    const a=document.createElement("a");a.href=url;a.download=exportName;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);busy=false;status("Excel-fil skapad lokalt.");
  }else if(data.type==="error"){if(batch){fileFailed(data.message);return}busy=false;pending=null;status(data.message)}
  else if(data.type==="fatal"){ready=false;busy=false;pending=null;queue=[];batch=null;status(data.message)}
  else if(data.type==="log")status(data.message);
  buttons();
};
worker.onerror=e=>{busy=false;ready=false;queue=[];batch=null;pending=null;status(e.message||"Worker-fel");buttons()};
$("#open").onclick=()=>$("#file").click();$("#file").onchange=e=>{loadFiles(e.target.files);e.target.value=""};$("#search").oninput=exams;$("#filter").oninput=render;
function exportRows(all){if(busy)return;busy=true;buttons();status("Skapar Excel…");exportName="PEX-"+(all?"alla":"urval")+".xlsx";const cols=all?[SOURCE,...headers.map((_,i)=>i).filter(i=>i!==SOURCE)]:visible;worker.postMessage({type:"export",payload:{headers:cols.map(i=>headers[i]),rows:(all?rows:filtered()).map(r=>cols.map(i=>r[i]))}})}
$("#export").onclick=()=>exportRows(false);$("#exportAll").onclick=()=>exportRows(true);
document.addEventListener("dragover",e=>{if(e.dataTransfer.types.includes("Files")){e.preventDefault();$("#drop").classList.add("drag")}});document.addEventListener("dragleave",e=>{if(!e.relatedTarget)$("#drop").classList.remove("drag")});document.addEventListener("drop",e=>{e.preventDefault();$("#drop").classList.remove("drag");if(e.dataTransfer.files.length)loadFiles(e.dataTransfer.files)});

 // Resizable examination panel; only the preferred width is stored locally.
 {
   const main=$("#drop"),handle=$("#sidebarSplitter"),sidebar=main.querySelector("aside");
   const key="pex-reader.sidebar-width";
   let preferred=250,drag=null;
   try{const saved=Number(localStorage.getItem(key));if(Number.isFinite(saved)&&saved>0)preferred=saved}catch{}
   const limits=()=>{const w=main.clientWidth;return [Math.min(160,Math.floor(w*.4)),Math.max(Math.min(160,Math.floor(w*.4)),Math.min(800,Math.floor(w*.7),w-100))]};
   function apply(){
     const [min,max]=limits(),width=Math.round(Math.max(min,Math.min(max,preferred)));
     main.style.setProperty("--sidebar-width",width+"px");
     handle.setAttribute("aria-valuemin",String(min));
     handle.setAttribute("aria-valuemax",String(max));
     handle.setAttribute("aria-valuenow",String(width));
   }
   function save(){try{localStorage.setItem(key,String(preferred))}catch{}}
   function change(width){const [min,max]=limits();preferred=Math.round(Math.max(min,Math.min(max,width)));apply()}
   handle.addEventListener("pointerdown",e=>{
     if(e.button!==0||drag)return;
     e.preventDefault();handle.focus();
     drag={id:e.pointerId,x:e.clientX,width:sidebar.getBoundingClientRect().width};
     handle.setPointerCapture(e.pointerId);main.classList.add("resizing");
   });
   handle.addEventListener("pointermove",e=>{if(drag&&drag.id===e.pointerId)change(drag.width+e.clientX-drag.x)});
   function finish(e){if(!drag||drag.id!==e.pointerId)return;drag=null;main.classList.remove("resizing");save()}
   for(const event of ["pointerup","pointercancel","lostpointercapture"])handle.addEventListener(event,finish);
   handle.addEventListener("keydown",e=>{
     const width=sidebar.getBoundingClientRect().width,[min,max]=limits();
     if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
     e.preventDefault();change(e.key==="Home"?min:e.key==="End"?max:width+(e.key==="ArrowLeft"?-1:1)*(e.shiftKey?50:10));save();
   });
   handle.addEventListener("dblclick",()=>{preferred=250;apply();save()});
   new ResizeObserver(apply).observe(main);apply();
 }
