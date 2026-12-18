#!/usr/bin/env node
// Builds the guard's evidence from the test runs of NISH as it is and of the candidate. Run by the judge, from
// NISH's own copy of the robot. Each result is "success" only if the candidate made nothing worse.
//   node upstream/bin/evidence.mjs --candidate <sha> --refined <dir> --base <dir> --cand <dir> --out evidence.json
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { compareTests, compareTypecheck, compareCheckOutput, budgetFromReport, compareBundle } from "../lib/evidence.mjs";
import { parseTscErrors } from "../lib/refine.mjs";
import { compareSimulations } from "../../tools/simulator/lib/compare.mjs";

const { values: a } = parseArgs({ options: { candidate: { type: "string" }, refined: { type: "string" }, base: { type: "string" }, cand: { type: "string" }, out: { type: "string", default: "evidence.json" } } });
const read = (dir, f) => { try { return dir && existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), "utf8")) : null; } catch { return null; } };

// The test job records which commit it tested; evidence for another commit is no evidence.
const testedCommit = read(a.cand, "tested.json")?.commit;
const candOk = testedCommit === a.candidate;
const candFile = (f) => (candOk ? read(a.cand, f) : null);

const typecheck = compareTypecheck(read(a.refined, "typecheck-base.json"), read(a.refined, "typecheck-candidate.json"), parseTscErrors);
const server = compareTests(read(a.base, "server.json"), candFile("server.json"));
const web = compareTests(read(a.base, "web.json"), candFile("web.json"));
const i18n = compareCheckOutput(read(a.base, "i18n.json"), candFile("i18n.json"));
const bundle = compareBundle(read(a.base, "bundle.json"), candFile("bundle.json"));
const brand = compareCheckOutput(read(a.base, "brand.json"), candFile("brand.json"));
const sim = compareSimulations(read(a.base, "sim/simulation.json"), candFile("sim/simulation.json"));
const word = (r) => (r.result === "missing" ? "missing" : r.result);
const evidence = {
  candidate: a.candidate,
  results: {
    typecheck: word(typecheck),
    "server-tests": word(server),
    "web-tests": word(web),
    "budget-test": candOk ? budgetFromReport(candFile("server.json")) : "missing",
    i18n: word(i18n),
    "replay-tokens": word(sim),
    brand: word(brand),
    "perf-bundle": word(bundle),
  },
  details: { typecheck: typecheck.detail, "server-tests": server.detail, "web-tests": web.detail, i18n: i18n.detail, "replay-tokens": sim.detail, brand: brand.detail, "perf-bundle": bundle.detail, testedCommit: testedCommit ?? null },
};
writeFileSync(a.out, JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence.results));
