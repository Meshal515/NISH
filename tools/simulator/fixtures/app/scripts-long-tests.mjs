// A long test run with four failures, as a real suite prints it.
const lines = [];
for (let i = 0; i < 1300; i++) lines.push(`  ✓ report formatter case ${i} keeps its columns aligned`);
const passing = process.argv.includes("--pass");
if (!passing) for (const at of [100, 400, 800, 1200]) lines[at] = `  ✗ report formatter case ${at} FAIL: expected "  12.00" to equal " 12.00"`;
lines.push(" Test Files  1 " + (passing ? "passed" : "failed") + " (1)", passing ? "      Tests  1300 passed (1300)" : "      Tests  4 failed | 1296 passed (1300)");
console.log(lines.join("\n"));
process.exit(passing ? 0 : 1);
