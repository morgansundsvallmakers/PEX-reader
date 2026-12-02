const $=s=>document.querySelector(s);
const worker=new Worker("./worker.js?v=1",{type:"module"});
let ready=false,busy=false,headers=[],rows=[],selected=new Set(),visible=[],sort=null,asc=true,name="";
const status=s=>$("#status").textContent=s;
const normalize=v=>String(v??"").toLocaleLowerCase("sv");
const format=v=>v==null?"":typeof v==="number"?v.toLocaleString("sv-SE",{maximumFractionDigits:8}):String(v);
function buttons(){ $("#open").disabled=!ready||busy;$("#export").disabled=busy||!filtered().length;$("#exportAll").disabled=busy||!rows.length; }
function filtered(){const q=normalize($("#filter").value);const result=rows.filter(r=>selected.has(r[0])&&(!q||r.some(v=>normalize(v).includes(q)||normalize(format(v)).includes(q))));if(sort!==null)result.sort((a,b)=>{const x=a[sort],y=b[sort];if(x==null)return y==null?0:1;if(y==null)return -1;return (typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y),"sv",{numeric:true}))*(asc?1:-1)});return result}
function examNames(){return [...new Set(rows.map(r=>r[0]))].sort((a,b)=>a.localeCompare(b,"sv"))}
function exams(){
  const nav=$("#exams"), names=examNames(), q=normalize($("#search").value);
  nav.replaceChildren();
  $("#selectAll").disabled=!names.length;
  $("#selectNone").disabled=!selected.size;
  $("#examCount").textContent=selected.size+" av "+names.length+" valda";
  for(const value of names.filter(x=>normalize(x).includes(q))){
    const label=document.createElement("label"), box=document.createElement("input"), caption=document.createElement("span");
    label.className="exam-choice";
    box.type="checkbox";box.checked=selected.has(value);
    caption.textContent=value;
    box.onchange=()=>{
      if(box.checked)selected.add(value);else selected.delete(value);
      label.classList.toggle("active",box.checked);
      $("#examCount").textContent=selected.size+" av "+names.length+" valda";
      $("#selectNone").disabled=!selected.size;
      render();
    };
    label.classList.toggle("active",box.checked);
    label.append(box,caption);nav.append(label);
  }
}
$("#selectAll").onclick=()=>{selected=new Set(examNames());exams();render()};
$("#selectNone").onclick=()=>{selected.clear();exams();render()};
function choices(){const c=$("#choices");c.replaceChildren();headers.forEach((h,i)=>{const label=document.createElement("label"),box=document.createElement("input");box.type="checkbox";box.checked=visible.includes(i);box.disabled=i===2;if(i===2)label.title="Protokollnamnet visas alltid och är låst till vänster.";box.onchange=()=>{if(!box.checked&&i===2){box.checked=true;return}visible=box.checked?[...visible,i].sort((a,b)=>a===2?-1:b===2?1:a-b):visible.filter(x=>x!==i);render()};label.append(box," "+h);c.append(label)})}
function render(){const data=filtered();$("#heading").textContent=selected.size===0?"Inga undersökningar valda":selected.size===examNames().length?"Alla undersökningar":selected.size===1?[...selected][0]:selected.size+" valda undersökningar";$("#count").textContent=rows.length?data.length+" av "+rows.length+" protokollrader":"";const head=$("thead"),body=$("tbody");head.replaceChildren();body.replaceChildren();const tr=document.createElement("tr");for(const i of visible){const th=document.createElement("th"),b=document.createElement("button");b.textContent=headers[i]+(sort===i?(asc?" ↑":" ↓"):"");b.onclick=()=>{asc=sort===i?!asc:true;sort=i;render()};if(i===2)th.classList.add("fixed-protocol");th.append(b);tr.append(th)}head.append(tr);const frag=document.createDocumentFragment();for(const r of data){const tr=document.createElement("tr");for(const i of visible){const td=document.createElement("td");td.textContent=format(r[i]);if(i===2)td.classList.add("fixed-protocol");tr.append(td)}frag.append(tr)}body.append(frag);$("#empty").hidden=data.length>0;$("#empty").textContent=rows.length?(selected.size?"Inga matchande protokoll.":"Välj en eller flera undersökningar till vänster."):"Öppna eller släpp en PEX-backup (SQLite) här.";buttons()}
async function load(file){if(!ready||busy||!file)return;busy=true;buttons();status("Läser "+file.name+" lokalt…");try{const buffer=await file.arrayBuffer();name=file.name;worker.postMessage({type:"file",name,buffer},[buffer])}catch(e){busy=false;status(String(e));buttons()}}
worker.onmessage=({data})=>{if(data.type==="ready"){ready=true;status("Redo · öppna en PEX-backup");}else if(data.type==="loaded"){headers=data.result.headers;rows=data.result.rows;visible=[2,0,7,9,10,11,12,13,17,18,24];selected=new Set(examNames());sort=null;$("#search").value="";$("#filter").value="";$("#filename").textContent=name;busy=false;status("Databas läst lokalt. Kontrollera parameterenheter mot originalsystemet.");choices();exams();render()}else if(data.type==="exported"){const url=URL.createObjectURL(new Blob([data.buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));const a=document.createElement("a");a.href=url;a.download=$("#filename").textContent.replace(/\.[^.]+$/,"")+"-urval.xlsx";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);busy=false;status("Excel-fil skapad lokalt.")}else if(["error","fatal"].includes(data.type)){busy=false;status(data.message)}else if(data.type==="log")status(data.message);buttons()};
worker.onerror=e=>{busy=false;ready=false;status(e.message||"Worker-fel");buttons()};
$("#open").onclick=()=>$("#file").click();$("#file").onchange=e=>{load(e.target.files[0]);e.target.value=""};$("#search").oninput=exams;$("#filter").oninput=render;
function exportRows(all){if(busy)return;busy=true;buttons();status("Skapar Excel…");const cols=all?headers.map((_,i)=>i):visible;worker.postMessage({type:"export",payload:{headers:cols.map(i=>headers[i]),rows:(all?rows:filtered()).map(r=>cols.map(i=>r[i]))}})}
$("#export").onclick=()=>exportRows(false);$("#exportAll").onclick=()=>exportRows(true);
document.addEventListener("dragover",e=>{if(e.dataTransfer.types.includes("Files")){e.preventDefault();$("#drop").classList.add("drag")}});document.addEventListener("dragleave",e=>{if(!e.relatedTarget)$("#drop").classList.remove("drag")});document.addEventListener("drop",e=>{e.preventDefault();$("#drop").classList.remove("drag");if(e.dataTransfer.files.length===1)load(e.dataTransfer.files[0]);else status("Välj en fil åt gången.")});
