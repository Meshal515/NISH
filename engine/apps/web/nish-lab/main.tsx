import { createRoot } from "react-dom/client";
import { useState } from "react";
import { ChevronDownIcon, FolderGit2Icon, XIcon } from "lucide-react";
import { NishMark } from "../src/components/nish/NishMark";
import { DraftWorkspace, FirstProject, ProblemDetails, ReplySummary } from "../src/components/nish/Surfaces";
import { nishCopy } from "../src/components/nish/copy";
import "./lab.css";

const options = ["draft", "first", "receipt", "missing", "loading", "error", "buttons"] as const;
function DesignLab() {
  const [lang, language] = useState("ar");
  const [dark, theme] = useState(true);
  const [sample, select] = useState<string>("draft");
  const [last, record] = useState("");
  const [project, switchProject] = useState(false);
  const { t, dir, isArabic } = nishCopy(lang);
  const mark = <NishMark aria-hidden />;
  const code = "Could not start Codex CLI\nPermission denied · /workspace/nish/bin/codex";
  const titles = isArabic ? ["مراجعة تعديلات قائمة الملفات", "إصلاح اتجاه النص في Terminal", "إعداد نسخة تجريبية لأندرويد"] :
    ["Review the file tree changes", "Fix text direction in Terminal", "Prepare an Android test build"];
  return <div dir={dir} lang={lang} className={dark ? "lab dark" : "lab"}>
    <header>
      <select aria-label="Example" value={sample} onChange={e => {select(e.target.value);record("");}}>
        {options.map(name => <option key={name}>{name}</option>)}
      </select>
      <button onClick={() => language(isArabic ? "en" : "ar")}>{isArabic ? "English" : "العربية"}</button>
      <button aria-pressed={dark} onClick={() => theme(!dark)}>{dark ? "Light" : "Dark"}</button>
    </header>
    <main>
      {sample === "first" ? <FirstProject t={t} mark={mark} add={()=>record(t.add)} scratch={()=>record(t.scratch)} /> :
        sample === "draft" ? <DraftWorkspace t={t} mark={mark} group={null}
          project={<button type="button" onClick={()=>switchProject(!project)}><FolderGit2Icon/><bdi>{project ? "android / تطبيق المشروع التجريبي" : "NISH"}</bdi><ChevronDownIcon/></button>}
          scratch={<button onClick={()=>select("first")}>{t.scratch}</button>}
          recent={project ? [] : titles.map((title, i) => ({key: String(i), title, onOpen:()=>record(title), status: i === 0 ? "review" : "recent"}))} /> :
        sample === "error" ? <ProblemDetails t={t} message={code} copy={value=>navigator.clipboard.writeText(value)} /> :
        sample === "buttons" ? <div className="n-actions">
          <button className="n-command" onClick={()=>record(t.add)}>{t.add}</button>
          <button className="n-command" data-tone="quiet" aria-pressed={project} onClick={()=>switchProject(!project)}>{project?t.remove:t.choose}</button>
          <button className="n-command" disabled>{t.unavailableProvider}</button>
          <button className="n-command" disabled aria-busy>{t.calculating}</button>
        </div> :
        <section className="lab-sheet">
          <div><h1>{t.details}</h1><button aria-label={t.dismiss} onClick={()=>select("draft")}><XIcon/></button></div>
          <ReplySummary t={t} cost={sample === "receipt" ? "$0.0342" : null} pending={sample==="loading"}
            identity={[[t.account,"Studio"],[t.model,"Code / Preview"],[t.time,"12:48"],[t.took,isArabic ? "14 ث" : "14s"]]}
            tokens={[[t.input,sample==="missing"?t.unavailable:"3,805"],[t.output,sample==="missing"?t.unavailable:"922"]]}
            partial={false} subagents={false} />
        </section>}
      <output>{last}</output>
    </main>
  </div>;
}

createRoot(document.getElementById("root")!).render(<DesignLab />);
