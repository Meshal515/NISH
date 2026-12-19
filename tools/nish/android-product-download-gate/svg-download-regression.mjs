import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";

const actions = readFileSync(process.argv[2], "utf8");
const mediaContent = readFileSync(process.argv[3], "utf8");
const text = '<svg xmlns="http://www.w3.org/2000/svg"><text fill="#8048f2">حفظ %</text></svg>';
const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text) + "#ignored";
const compile = (source, globals, result) => {
  const js = stripTypeScriptTypes(source)
    .replace(/^import[^;]+;[\r\n]*/gm, "")
    .replace(/^export /gm, "");
  return new Function(...Object.keys(globals), js+"\nreturn "+result+";")(...Object.values(globals));
};
const functions = actions.slice(actions.indexOf("function mediaFileName("),
                               actions.indexOf("\nexport function MediaActions("));

function setup(cancel = false) {
  const calls = [];
  const read = compile(mediaContent, {
   fetch: () => {throw new Error("Local SVG must not fetch a URL");},
   m: x => x, msg: x => x,
  }, "readMediaBlob");
  const useMedia = compile(functions, {
   window: {NishNative:{}},
   hostPreviewMimeTypeFromExtension: s => s === ".svg" ? "image/svg+xml" : null,
   useEnvironmentQuery: () => ({data:null,error:null}),
   useAtomQueryRunner: () => () => {throw new Error("The sanitized data URL has no asset entitlement to mint");},
   assetEnvironment:{createUrl:{}},
   readMediaBlob: source=>{calls.push(["read"]); return read(source);},
   saveNishDownload: async ({name,mimeType,source}) => {
     calls.push(["begin",name,mimeType]);
     if (!cancel) {
       const blob = await source();
       calls.push(["saved",blob.type,Buffer.from(await blob.arrayBuffer())]);
     }
   },
   downloadMedia: () => {throw new Error("Android falls back to browser");},
  }, "useMediaActions");
  return {calls,save:useMedia({kind:"image",name:"generated.svg",src:url}).save};
}

test("sanitized SVG preview downloads exact UTF-8 data bytes, preserving Arabic and #", async () => {
  const {save,calls}=setup();
  const promise=save();
  assert.deepEqual(calls,[["begin","generated.svg","image/svg+xml"]]);
  await promise;
  assert.deepEqual(calls.slice(1),[["read"],["saved","image/svg+xml",Buffer.from(text)]]);
});
test("cancelled SVG download does not decode or fetch bytes",async()=>{
  const {save,calls}=setup(true);await save();
  assert.deepEqual(calls,[["begin","generated.svg","image/svg+xml"]]);
});
