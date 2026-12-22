import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {test} from "node:test";

function setup({native = true, allow = true, denied = false, cancel = false} = {}) {
  const log = [];
  const source = readFileSync(process.argv[2], "utf8");
  let invocation;
  let toast;
  const globals = {
    window: native ? {NishNative:{}} : {},
    thrownErrorMessage: e => e instanceof Error ? e.message : undefined,
    squashAtomCommandFailure: () => new Error("Denied by RPC"),
    AuthFilesystemReadScope: "filesystem:read",
    hostPreviewMimeTypeFromExtension: extension => ({".html":"text/html",".pdf":"application/pdf"})[extension] ?? null,
    useGT: () => (parts,...args) => String.raw({raw:parts},...args),
    resolveAssetUrl: (base,path) => base.concat(path),
    m: (x) => x,
    assetEnvironment:{createUrl:{}},
    readPreparedConnection: () => ({httpBaseUrl:"https://host.fixture"}),
    useEnvironmentScope: () => allow,
    useAtomQueryRunner: () => async item => {
      log.push(["mint", item.input.resource]);
      return denied ? {_tag:"Failure"} : {_tag:"Success", value:{relativeUrl:"/fixture/download"}};
    },
    downloadMedia: async (...args) => { log.push(["browser", ...args]); },
    saveNishDownload: ({source,...options}) => {
      log.push(["native",options]);
      return invocation = cancel ? Promise.resolve() : Promise.resolve().then(async () => {
        log.push(["picker"]);
        return source().then(url => log.push(["save",url]));
      });
    },
    toastManager: {add(error) { toast=error; log.push(["toast",error.title]); }},
  };
  const module = stripTypeScriptTypes(source,{mode:"strip"})
    .replace(/^import[^;]+;[\r\n]*/gm, "")
    .replace(/^export function useFileDownload/m,"function useFileDownload");
  const useFileDownload = new Function(...Object.keys(globals), module + "\nreturn useFileDownload;")(...Object.values(globals));
  return {log, download:useFileDownload("test"), getInvocation:()=>invocation,getToast:()=>toast};
}
const idle = () => new Promise((done)=>setImmediate(done));
for(const [ext,mime] of [["html","text/html"],["pdf","application/pdf"],["bin","application/octet-stream"]]){
  test("native workspace Download "+ext+" opens picker before path or grant", async () => {
    const {log,download}=setup();
    const name="مثال."+ext;
    download("/project",{name,resolvePath:async()=>{log.push(["resolve"]); return "/project/"+name;}});
    assert.deepEqual(log,[["native",{name,mimeType:mime}]]);
    await idle();
    assert.deepEqual(log.slice(1),[["picker"],["resolve"],["mint",{_tag:"draft-workspace-file",cwd:"/project",path:"/project/"+name,disposition:"attachment"}],["save","https://host.fixture/fixture/download"]]);
  });
}
test("cancel does not resolve workspace path, mint, fetch or report an error", async () => {
  const {log,download}=setup({cancel:true});
  download("/project",{name:"output.html",resolvePath:async()=>{throw Error("must not resolve on cancel");}});
  await idle();
  assert.deepEqual(log,[["native",{name:"output.html",mimeType:"text/html"}]]);
});
test("denied grant after picker reports an error and never saves", async () => {
  const {log,download,getToast}=setup({denied:true});
  download("/project","/project/out.pdf");
  await idle();
  assert.deepEqual(log.map(entry=>entry[0]),["native","picker","mint","toast"]);
  assert.equal(getToast().description,"Denied by RPC");
});
test("missing filesystem scope hides the action",() => assert.equal(setup({allow:false}).download,null));
test("browser/desktop existing download does not use the native bridge", async () => {
  const {log,download}=setup({native:false});
  download("/project","/project/out.pdf");
  await idle();
  assert.equal(log[0][0],"mint");
  assert.deepEqual(log[1],["browser","https://host.fixture/fixture/download","out.pdf"]);
});
