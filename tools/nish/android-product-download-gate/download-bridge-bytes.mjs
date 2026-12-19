
import assert from "node:assert/strict";
import {createHash, randomUUID} from "node:crypto";
import {readFileSync, writeFileSync, mkdtempSync} from "node:fs";
import {createServer} from "node:http";
import {stripTypeScriptTypes} from "node:module";
import {MessageChannel} from "node:worker_threads";
import {test} from "node:test";
import {tmpdir} from "node:os";
import {join} from "node:path";
const repo=process.argv[2];
const hook=stripTypeScriptTypes(readFileSync(join(repo,"engine/apps/web/src/components/files/useFileDownload.ts"),"utf8")).replace(/^import[^;]+;[\r\n]*/gm,"").replace(/^export /gm,"");
const bridge=stripTypeScriptTypes(readFileSync(join(repo,"engine/apps/web/src/components/nish/saveDownload.ts"),"utf8")).replace(/^export /gm,"");
const input=[
 ["result.html","text/html",Buffer.from("77u/PCFkb2N0eXBlIGh0bWw+PGh0bWwgZGlyPXJ0bCBsYW5nPWFyPjxtZXRhIGNoYXJzZXQ9dXRmLTg+PHRpdGxlPk5JU0g8L3RpdGxlPjxib2R5PtmF2YTZgSDYp9iu2KrYqNin2LEg2YXYrdmE2Yo8L2JvZHk+PC9odG1sPg0K","base64")],
 ["result.pdf","application/pdf",Buffer.from("JVBERi0xLjQKJfH/4aoKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA0MjAgMjQwXSAvUmVzb3VyY2VzIDw8IC9Gb250IDw8IC9GMSA0IDAgUiA+PiA+PiAvQ29udGVudHMgNSAwIFIgPj4KZW5kb2JqCjQgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhID4+CmVuZG9iago1IDAgb2JqCjw8IC9MZW5ndGggNjEgPj4Kc3RyZWFtCkJUIC9GMSAxNSBUZiA0MCAxNTQgVGQgKE5JU0ggLSBzeW50aGV0aWMgc2F2ZSBmaXh0dXJlKSBUaiBFVAplbmRzdHJlYW0KZW5kb2JqCnhyZWYKMCA2CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAxNSAwMDAwMCBuIAowMDAwMDAwMDY0IDAwMDAwIG4gCjAwMDAwMDAxMjEgMDAwMDAgbiAKMDAwMDAwMDI0NyAwMDAwMCBuIAowMDAwMDAwMzE3IDAwMDAwIG4gCnRyYWlsZXIKPDwgL1NpemUgNiAvUm9vdCAxIDAgUiA+PgpzdGFydHhyZWYKNDI3CiUlRU9GCg==","base64")],
 ["result.bin","application/octet-stream",Buffer.from(Array.from({length:217193},(_,i)=>i%251))],
];
const byName=new Map(input.map(([name,mime,bytes])=>[name,{mime,bytes}]));
const disk=mkdtempSync(join(tmpdir(),"nish-download-bytes-"));
const log=[];
// These bytes match the valid fixtures in ../android-save-gate/fixtures.py.
const digest=(buffer)=>createHash("sha256").update(buffer).digest("hex");
const service=createServer((req,res)=>{
 const name=decodeURIComponent((req.url||"").slice(1));
 const rec=byName.get(name);
 log.push(["get",name]);
 if(!rec) {res.writeHead(403).end("unavailable"); return;}
 res.writeHead(200,{"content-type":"application/octet-stream","Content-Length":rec.bytes.length}).end(rec.bytes);
});
await new Promise(r=>service.listen(0,"127.0.0.1",r));
const address=service.address();const href="http://127.0.0.1:"+address.port;
const newContext=(pick,allowedName)=>{
 const start=log.length;const handlers=new Map();const channel=new MessageChannel();
 const window={location:{origin:"http://127.0.0.1:3873",pathname:"/thread/fixture",href:"http://127.0.0.1:3873/thread/fixture"},NishNative:{},navigator:{userActivation:{isActive:true}},addEventListener:(key,fn)=>{handlers.set(key,fn)},removeEventListener:(key)=>{handlers.delete(key)}};window.top=window;
 let resolve;
 const complete=new Promise(r=>{resolve=r;});
 const functionCode=new Function("window","document","thrownErrorMessage","squashAtomCommandFailure","AuthFilesystemReadScope","hostPreviewMimeTypeFromExtension","useGT","resolveAssetUrl","m","assetEnvironment","readPreparedConnection","useEnvironmentScope","useAtomQueryRunner","downloadMedia","toastManager",bridge+"\n"+hook+"\nreturn {initNishSave,useFileDownload};");
 const code=functionCode(window,{documentElement:{lang:"en"}},x=>x.message,()=>new Error("Denied"),"read",ext=>({".html":"text/html",".pdf":"application/pdf"})[ext]??null,()=>(parts,...args)=>String.raw({raw:parts},...args),(base,path)=>base+path,x=>x,{createUrl:{}},()=>({httpBaseUrl:href}),()=>true,()=>async ({input})=>{
 const name=input.resource.path.split("/").at(-1);
 log.push(["grant",name]);
 return {_tag:"Success",value:{relativeUrl:"/"+encodeURIComponent(name)}}
 },()=>{throw Error("Native route unexpectedly used an anchor");},{add(error){log.push(["error",error.title]);resolve("denied");}});
 const stop=code.initNishSave();
 const nonce=randomUUID();assert.equal(window.__nishPrepareSave(nonce,window.location.origin),true);
 handlers.get("message")({data:nonce,isTrusted:true,source:null,ports:[channel.port1]});
 let written;
 channel.port2.onmessage=({data})=>{
   const j=JSON.parse(data);
   if(j.op==="begin"){
     assert.equal(j.name,allowedName); log.push(["begin",j.name,j.mime]);
     written=[];
     channel.port2.postMessage(JSON.stringify({id:j.id,status:pick?"ready":"cancelled",offset:0}));
   } else if(j.op==="chunk"){
     assert.equal(j.offset,Buffer.concat(written).length);
     const part=Buffer.from(j.data,"base64"); written.push(part);
     channel.port2.postMessage(JSON.stringify({id:j.id,status:"ack",offset:j.offset+part.length}));
   } else if(j.op==="finish"){
     const bytes=Buffer.concat(written);assert.equal(j.offset,bytes.length);
     writeFileSync(join(disk,allowedName),bytes);log.push(["written",allowedName,bytes.length]);
     channel.port2.postMessage(JSON.stringify({id:j.id,status:"saved",offset:j.offset}));
     resolve("saved");
   } else if(j.op==="abort"){
     log.push(["abort",allowedName]); if(!pick)resolve("cancel");
   }
 };
 const end=()=>{stop();channel.port2.close();};
 return {download:code.useFileDownload("test"),complete,end,seq:()=>log.slice(start)};
};
for(const [name,mime,bytes] of input){
 await test("download lifecycle with real fetch and save bridge: "+name,{timeout:5000},async()=>{
  const ctx=newContext(true,name);
  try{ctx.download("/fixture",{name,resolvePath:async()=>"/fixture/"+name});
   assert.equal(await ctx.complete,"saved");
   const actual=readFileSync(join(disk,name));
   assert.equal(digest(actual),digest(bytes));
   assert.deepEqual(ctx.seq().map(x=>x[0]),["begin","grant","get","written"]);
   assert.equal(ctx.seq()[0][2],mime);
   process.stdout.write(name+" "+actual.length+" bytes SHA256 "+digest(actual)+"\n");
  } finally {ctx.end();}
 });
}
await test("cancellation does not request bytes",{timeout:5000},async()=>{
 const ctx=newContext(false,"cancel.pdf"); try {ctx.download("/fixture","/fixture/cancel.pdf");assert.equal(await ctx.complete,"cancel");assert.deepEqual(ctx.seq().map(x=>x[0]),["begin","abort"]);} finally {ctx.end();}
});
await test("denied response reports error; no saved acknowledgement",{timeout:5000},async()=>{
 const ctx=newContext(true,"denied.pdf");try{ctx.download("/fixture","/fixture/denied.pdf");assert.equal(await ctx.complete,"denied");await new Promise(r=>setImmediate(r));assert.deepEqual(ctx.seq().slice(0,3).map(x=>x[0]),["begin","grant","get"]);assert.equal(ctx.seq().some(x=>x[0]==="written"),false);} finally {ctx.end();}
});
service.closeAllConnections();service.close();
