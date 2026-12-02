const $=s=>document.querySelector(s);
const worker=new Worker("./worker.js?v=1",{type:"module"});
let ready=false,busy=false,headers=[],rows=[],selected=new Set(),expanded=new Set(),visible=[],sort=null,asc=true,name="";
const status=s=>$("#status").textContent=s;
const normalize=v=>String(v??"").toLocaleLowerCase("sv");
const format=v=>v==null?"":typeof v==="number"?v.toLocaleString("sv-SE",{maximumFractionDigits:8}):String(v);
function buttons(){ $("#open").disabled=!ready||busy;$("#export").disabled=busy||!filtered().length;$("#exportAll").disabled=busy||!rows.length; }
function filtered(){const q=normalize($("#filter").value);const result=rows.filter(r=>selected.has(r)&&(!q||r.some(v=>normalize(v).includes(q)||normalize(format(v)).includes(q))));if(sort!==null)result.sort((a,b)=>{const x=a[sort],y=b[sort];if(x==null)return y==null?0:1;if(y==null)return -1;return (typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),"sv",{numeric:true}))*(asc?1:-1)});return result}
function examGroups(){
  const groups=new Map();
  for(const r of rows){if(!groups.has(r[0]))groups.set(r[0],[]);groups.get(r[0]).push(r)}
  return groups;
}
function selectedExams(){return [...new Set([...selected].map(r=>r[0]))]}
function updateExamCount(){
  $("#examCount").textContent=selectedExams().length+" av "+examGroups().size+" undersökningar · "+selected.size+" av "+rows.length+" protokoll";
  $("#selectAll").disabled=!rows.length||selected.size===rows.length;
  $("#selectNone").disabled=!selected.size;
}
function exams(){
  const nav=$("#exams"),groups=examGroups(),q=normalize($("#search").value),scroll=nav.scrollTop;
  nav.replaceChildren();
  updateExamCount();
  for(const [value,items] of [...groups].sort(([a],[b])=>a.localeCompare(b,"sv"))){
    if(q&&!normalize(value).includes(q)&&!items.some(r=>normalize(r[2]).includes(q)))continue;
    const group=document.createElement("div"), line=document.createElement("div"), toggle=document.createElement("button"),label=document.createElement("label"),box=document.createElement("input"),caption=document.createElement("span"),count=document.createElement("small"),children=document.createElement("div");
    group.className="exam-group";line.className="exam-line";toggle.className="exam-toggle";label.className="exam-choice";children.className="protocol-children";
    box.type="checkbox";caption.textContent=value;count.className="protocol-count";
    label.append(box,caption,count);line.append(toggle,label);group.append(line,children);
    const childBoxes=[];
    function sync(){
      const n=items.filter(r=>selected.has(r)).length;
      box.checked=n===items.length;box.indeterminate=n>0&&n<items.length;
      count.textContent=n+"/"+items.length;label.classList.toggle("active",n>0);
      for(const [r,b,l] of childBoxes){b.checked=selected.has(r);l.classList.toggle("active",b.checked)}
      updateExamCount();
    }
    function syncExpansion(){
      const open=expanded.has(value)||Boolean(q);
      children.hidden=!open;toggle.textContent=open?"▾":"▸";toggle.setAttribute("aria-expanded",String(open));toggle.setAttribute("aria-label",(open?"Dölj ":"Visa ")+"protokoll för "+value);
    }
    toggle.type="button";toggle.onclick=()=>{if(q)return;if(expanded.has(value))expanded.delete(value);else expanded.add(value);syncExpansion()};
    box.onchange=()=>{for(const r of items){if(box.checked)selected.add(r);else selected.delete(r)}sync();render()};
    const duplicates=new Map();
    for(const r of items)duplicates.set(r[2],(duplicates.get(r[2])||0)+1);
    for(const r of items){
      const child=document.createElement("label"),b=document.createElement("input"),text=document.createElement("span");
      child.className="protocol-choice";b.type="checkbox";
      text.textContent=r[2]+(duplicates.get(r[2])>1?" · "+r[1]+" / "+r[3]+" (ID "+r[25]+")":"");
      child.title=r[1]+" · "+r[2]+" · ordning "+r[3];
      child.append(b,text);children.append(child);childBoxes.push([r,b,child]);
      b.onchange=()=>{if(b.checked)selected.add(r);else selected.delete(r);sync();render()};
    }
    sync();syncExpansion();nav.append(group);
  }
  nav.scrollTop=scroll;
}
$("#selectAll").onclick=()=>{selected=new Set(rows);exams();render()};
$("#selectNone").onclick=()=>{selected.clear();exams();render()};
function choices(){const c=$("#choices");c.replaceChildren();headers.forEach((h,i)=>{const label=document.createElement("label"),box=document.createElement("input");box.type="checkbox";box.checked=visible.includes(i);box.disabled=i===2;if(i===2)label.title="Protokollnamnet visas alltid och är låst till vänster.";box.onchange=()=>{if(!box.checked&&i===2){box.checked=true;return}visible=box.checked?[...visible,i].sort((a,b)=>a===2?-1:b===2?1:a-b):visible.filter(x=>x!==i);render()};label.append(box," "+h);c.append(label)})}
function render(){const data=filtered();$("#heading").textContent=selected.size===0?"Inga undersökningar valda":selected.size===rows.length?"Alla undersökningar":selectedExams().length===1?selectedExams()[0]:selectedExams().length+" valda undersökningar";$("#count").textContent=rows.length?data.length+" av "+rows.length+" protokollrader":"";const head=$("thead"),body=$("tbody");head.replaceChildren();body.replaceChildren();const tr=document.createElement("tr");for(const i of visible){const th=document.createElement("th"),b=document.createElement("button");b.textContent=headers[i]+(sort===i?(asc?" ↑":" ↓"):"");b.onclick=()=>{asc=sort===i?!asc:true;sort=i;render()};if(i===2)th.classList.add("fixed-protocol");th.append(b);tr.append(th)}head.append(tr);const frag=document.createDocumentFragment();for(const r of data){const tr=document.createElement("tr");for(const i of visible){const td=document.createElement("td");td.textContent=format(r[i]);if(i===2)td.classList.add("fixed-protocol");tr.append(td)}frag.append(tr)}body.append(frag);$("#empty").hidden=data.length>0;$("#empty").textContent=rows.length?(selected.size?"Inga matchande protokoll.":"Välj en eller flera undersökningar till vänster."):"Öppna eller släpp en PEX-backup (SQLite) här.";buttons()}
async function load(file){if(!ready||busy||!file)return;busy=true;buttons();status("Läser "+file.name+" lokalt…");try{const buffer=await file.arrayBuffer();name=file.name;worker.postMessage({type:"file",name,buffer},[buffer])}catch(e){busy=false;status(String(e));buttons()}}
worker.onmessage=({data})=>{if(data.type==="ready"){ready=true;status("Redo · öppna en PEX-backup");}else if(data.type==="loaded"){headers=data.result.headers;rows=data.result.rows;visible=[2,0,7,9,10,11,12,13,17,18,24];selected=new Set(rows);expanded=new Set();sort=null;$("#search").value="";$("#filter").value="";$("#filename").textContent=name;busy=false;status("Databas läst lokalt. Kontrollera parameterenheter mot originalsystemet.");choices();exams();render()}else if(data.type==="exported"){const url=URL.createObjectURL(new Blob([data.buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));const a=document.createElement("a");a.href=url;a.download=$("#filename").textContent.replace(/\.[^.]+$/,"")+"-urval.xlsx";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);busy=false;status("Excel-fil skapad lokalt.")}else if(["error","fatal"].includes(data.type)){busy=false;status(data.message)}else if(data.type==="log")status(data.message);buttons()};
worker.onerror=e=>{busy=false;ready=false;status(e.message||"Worker-fel");buttons()};
$("#open").onclick=()=>$("#file").click();$("#file").onchange=e=>{load(e.target.files[0]);e.target.value=""};$("#search").oninput=exams;$("#filter").oninput=render;
function exportRows(all){if(busy)return;busy=true;buttons();status("Skapar Excel…");const cols=all?headers.map((_,i)=>i):visible;worker.postMessage({type:"export",payload:{headers:cols.map(i=>headers[i]),rows:(all?rows:filtered()).map(r=>cols.map(i=>r[i]))}})}
$("#export").onclick=()=>exportRows(false);$("#exportAll").onclick=()=>exportRows(true);
document.addEventListener("dragover",e=>{if(e.dataTransfer.types.includes("Files")){e.preventDefault();$("#drop").classList.add("drag")}});document.addEventListener("dragleave",e=>{if(!e.relatedTarget)$("#drop").classList.remove("drag")});document.addEventListener("drop",e=>{e.preventDefault();$("#drop").classList.remove("drag");if(e.dataTransfer.files.length===1)load(e.dataTransfer.files[0]);else status("Välj en fil åt gången.")});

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
