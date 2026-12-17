
// Test page only. No JavascriptInterface. Do not replace or intercept transport.
window.NishNative = Object.freeze({});
const text = document.getElementById("state");
const state = value => { text.textContent = value; };
const token = crypto.randomUUID().slice(0,8);
let seen=[], busy=false, past=new Set();
initNishSave();
const synthetic = new MessageChannel();
window.postMessage("untrusted-test-message", location.origin, [synthetic.port1]);
window.addEventListener("message", e => {
  if(!/^[a-f0-9-]{36}$/.test(e.data))return;
  if(e.ports.length!==1||!e.isTrusted||e.source!==null){state("FAIL: host event identity");return;}
  // Observe the same port independently. Do not generate or alter any ACK.
  e.ports[0].addEventListener("message",event=>{
    try{seen.push(JSON.parse(event.data))}catch{seen.push({status:"invalid"})}
  });
  state("READY "+token);
});
const mime={pdf:"application/pdf",html:"text/html",bin:"application/octet-stream",empty:"text/plain"};
const bytes={pdf:610,html:129,bin:217193,empty:0};
function verified(op,kind){
  const statuses=seen.map(m=>m.status);
  const id=seen[0]?.id;
  if(!id||past.has(id)||seen.some(m=>m.id!==id))return false;
  past.add(id);
  if(op==="cancel") return statuses.join(",")==="cancelled";
  if(statuses[0]!=="ready"||seen[0].offset!==0)return false;
  if(op==="denied")return statuses.length===1;
  const saved=seen.at(-1);
  if(saved.status!=="saved"||saved.offset!==bytes[kind])return false;
  let offset=0;
  for(const m of seen.slice(1,-1)){
    if(m.status!=="ack"||!(m.offset>offset&&m.offset<=offset+49152))return false;
    offset=m.offset;
  }
  return offset===bytes[kind];
}
for(const button of document.querySelectorAll("button")){
  button.addEventListener("click",async()=>{
    if(busy)return;
    busy=true;
    seen=[];
    const op=button.dataset.mode;
    const kind=op==="cancel"||op==="denied"?"pdf":op;
    const path="fixture."+kind;
    state("PICK "+op);
    try{
      let threw=false;
      try{
        await saveNishDownload({name:"NISH-QA-"+token+"-"+op+"."+kind,mimeType:mime[kind],
          sizeBytes:kind==="html"?0:bytes[kind],source:async()=>op==="denied"?"/denied":"/bytes/"+path});
      }catch{threw=true;}
      if(threw!==(op==="denied")||!verified(op,kind))throw new Error("receipt");
      const check=op==="cancel"?"/cancel":op==="denied"?"/denial-result":"/verify/"+path;
      const actual=await fetch(check).then(r=>r.text());
      if(!actual.startsWith("PASS"))throw new Error("read-back");
      state(op==="denied"?"DENIED":"PASS "+op+" "+actual.slice(5));
    }catch{state("FAIL "+op)}
    finally{busy=false}
  });
}
