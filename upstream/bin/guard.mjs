#!/usr/bin/env node
// Judges a candidate commit against NISH. The rules come only from this robot's own folder, which the workflow
// checks out from NISH's branch, never from the candidate: an update cannot rewrite the rules it is judged by.
//   node upstream/bin/guard.mjs --base <sha> --candidate <sha> [--upstream t3=<clone>]... [--evidence <file>] [--out <dir>]
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { judge, loadSources } from "../lib/guard.mjs";
import { renderReport } from "../lib/report.mjs";

const { values: a } = parseArgs({
  options: {
    repo: { type: "string", default: "." },
    base: { type: "string" },
    candidate: { type: "string" },
    upstream: { type: "string", multiple: true, default: [] },
    evidence: { type: "string" },
    out: { type: "string", default: "upstream-out" },
    source: { type: "string", default: "t3" },
    plan: { type: "string" },
  },
});

const upstreams = Object.fromEntries(a.upstream.map((u) => { const i = u.indexOf("="); return [u.slice(0, i), resolve(u.slice(i + 1))]; }));
const evidence = a.evidence && existsSync(a.evidence) ? JSON.parse(readFileSync(a.evidence)) : null;
const out = resolve(a.out);
mkdirSync(out, { recursive: true });
const verdict = judge({ repo: resolve(a.repo), base: a.base, candidate: a.candidate, upstreams, evidence });
writeFileSync(join(out, "guard.json"), JSON.stringify(verdict, null, 2));
const plan = a.plan && existsSync(a.plan) ? JSON.parse(readFileSync(a.plan)) : null;
writeFileSync(join(out, "report.md"), renderReport({ source: loadSources()[a.source], plan, guard: verdict, evidence, runUrl: process.env.RUN_URL }));
console.log(JSON.stringify({ verdict: verdict.verdict, overall: verdict.overall }));
// Exit 0 only for a candidate ready for the owner; the workflow reads the verdict, never this code alone.
process.exit(verdict.verdict === "ready-for-approval" ? 0 : 3);
