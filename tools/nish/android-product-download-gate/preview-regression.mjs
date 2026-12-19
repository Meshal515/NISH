
import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
const source=readFileSync(process.argv[2],"utf8");
for(const [name,mime,functionName] of [['test.pdf','application/pdf','WorkspacePdfSaveAction'],['test.bin','application/octet-stream','LargeFileActions']]){
  test(functionName+" requests native save before URL mint",async()=>{
   const segment=source.split("function "+functionName+"(")[1].split('\nexport function ')[0];
   const behavior=segment.match(/onPress=\{\(\) => \{\n(\s+setSaving\(true\);[\s\S]*?\.finally\(\(\) => setSaving\(false\)\);)\n\s*\}\}/)[1];
   const consume=behavior.replaceAll("(cause: unknown)","(cause)");
   const steps=[];
   const run=new Function("props","setSaving","refreshAssetUrl","saveNishDownload","URL","document","fetch","setTimeout","showError","gt","toastManager","hostPreviewMimeTypeFromExtension",consume);
   run({name},(yes)=>steps.push(["spinner",yes]),async()=>{
      steps.push(["grant"]);
      return "https://example.test/download";
   },async ({name,mimeType,source})=>{
      steps.push(["native",{name,mimeType}]);
      await Promise.resolve();
      steps.push(["download",await source()]);
   },{createObjectURL:()=>"blob:old"},{createElement:()=>({click:()=>steps.push(["anchor"])})},async()=>({ok:true,blob:async()=>new Blob(["file"])}),()=>{},()=>{},()=>"",{add:()=>{}},()=>null);
   assert.deepEqual(steps,[["spinner",true],["native",{name,mimeType:mime}]]);
   await new Promise(done=>setImmediate(done));
   assert.deepEqual(steps.slice(2),[["grant"],["download","https://example.test/download"],["spinner",false]]);
  });
}
