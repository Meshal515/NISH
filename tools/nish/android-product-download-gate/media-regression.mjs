import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
const src=readFileSync(process.argv[2],"utf8");
const sourceFunction=src.slice(src.indexOf("function mediaFileName("),src.indexOf("\nexport function MediaActions("));
const init=stripTypeScriptTypes(sourceFunction).replace(/^export /gm,"");
function setup({native=true,mime="image/png",cancel=false}={}){
 const log=[];
 const functions={
 window:native?{NishNative:{}}:{},
 hostPreviewMimeTypeFromExtension:ext=>({".png":"image/png",".mp4":"video/mp4"})[ext]??null,
 mediaReferenceFileName:()=>"original."+mime.split("/")[1],
 AuthFilesystemReadScope:"read",
 sessionGrantsScope:()=>true,
 appAtomRegistry:{get(){throw new Error("unexpected session lookup")}},
 AsyncResult:{},
 useEnvironmentQuery:()=>({error:null,data:null}),
 environmentSession:{},
 assetEnvironment:{createUrl:{}},
 useAtomQueryRunner:()=>()=>{throw new Error("unexpected mint")},
 downloadMedia:async(url,name)=>log.push(["browser",url,name]),
 readMediaBlob:async(url)=>{log.push(["read",url]);return new Blob(["data"],{type:mime})},
 saveNishDownload:async({name,mimeType,source})=>{log.push(["native",name,mimeType]);if(!cancel) log.push(["bytes",(await source()).size]);},
 };
 const run=new Function(...Object.keys(functions),init+"\nreturn useMediaActions;")(...Object.values(functions));
 const ext=mime.split("/")[1];
 const args={kind:mime.startsWith("image")?"image":"video",name:"original."+ext,src:"https://example.test/media"};
 return {log,save:run(args).save};
}
for(const mime of ["image/png","video/mp4"]){
 test("Android context menu for "+mime+" calls native before reading", async()=>{
  const {save,log}=setup({mime});
  const out=save();
  assert.deepEqual(log,[["native","original."+mime.split("/")[1],mime]]);
  await out;
  assert.deepEqual(log.slice(1),[["read","https://example.test/media"],["bytes",4]]);
 });
}
test("Android cancel leaves media unread",async()=>{
 const {save,log}=setup({cancel:true});await save();assert.deepEqual(log,[["native","original.png","image/png"]]);
});
test("browser retains existing context media download", async()=>{
 const {save,log}=setup({native:false});await save();assert.deepEqual(log,[["browser","https://example.test/media","original.png"]]);
});
