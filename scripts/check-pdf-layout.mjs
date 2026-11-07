// PDF LAYOUT GATE — run before deploying ANY change to src/lib/plan/pdf.tsx (Aman 7 Nov, 5th squashed-PDF report).
// Run: node scripts/check-pdf-layout.mjs
// 1) pulls the 8 latest REAL plans read-only from the live DB (+ 2 full-feature samples), checks the STRUCTURE RULE
// (scripts/pdf-structure-check.mts), 2) renders each ~100 times with content pushed
// down step by step (so every block lands at every spot near a page end), 3) scans every page for squashed /
// overlapping text or text in the footer. Exit 1 = do not deploy. Needs python + pymupdf.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { execFileSync } from "node:child_process"

const env = Object.fromEntries(
  fs.readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "")] }),
)
const url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY
const res = await fetch(url + "/pg/query", {
  method: "POST",
  headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
  body: JSON.stringify({ query: "select id, title, data from plan_docs where data is not null order by updated_at desc limit 8" }),
})
const plans = await res.json()
if (!Array.isArray(plans) || !plans.length) throw new Error("could not read real plans: " + JSON.stringify(plans).slice(0, 200))

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aman-pdf-gate-"))
fs.writeFileSync(path.join(dir, "plans.json"), JSON.stringify(plans))
// STEP 1 (seconds): structure rule — no unbreakable block inside a breakable box, on real plans + full-feature samples
const sbundle = path.join("scripts", "_gate_structure.mjs")
execFileSync("npx", ["esbuild", "scripts/pdf-structure-check.mts", "--bundle", "--platform=node", "--format=esm",
  "--packages=external", "--jsx=automatic", "--outfile=" + sbundle, "--log-level=error"], { stdio: "inherit", shell: true })
const all = path.join(dir, "with-samples.json")
try {
  execFileSync("node", [sbundle, path.join(dir, "plans.json"), all], { stdio: ["ignore", "inherit", "ignore"] })
} catch {
  console.log("PDF LAYOUT GATE: FAIL (structure) — do not deploy")
  process.exit(1)
} finally {
  fs.rmSync(sbundle, { force: true })
}
const docs = JSON.parse(fs.readFileSync(all, "utf8"))

// STEP 2 (~20 min): render every plan at ~100 page positions and scan the pages
const bundle = path.join("scripts", "_gate_bundle.mjs")
execFileSync("npx", ["esbuild", "scripts/stress-real-plan.mts", "--bundle", "--platform=node", "--format=esm",
  "--packages=external", "--jsx=automatic", "--outfile=" + bundle, "--log-level=error"], { stdio: "inherit", shell: true })
try {
  for (const p of docs) {
    const id = p.id.slice(0, 8)
    console.log("render", id, p.title || "")
    for (const [mode, max, step] of [["r", 45, "0"], ["w", 60, "3"]]) {
      const out = path.join(dir, `${mode}_${id}`)
      fs.mkdirSync(out)
      execFileSync("node", [bundle, all, id, out, String(max)],
        { stdio: ["ignore", "ignore", "ignore"], env: { ...process.env, WATER_WORDS_STEP: step } })
    }
  }
} finally {
  fs.rmSync(bundle, { force: true })
}
try {
  execFileSync("python", ["-X", "utf8", "scripts/pdf-overlap-scan.py", path.join(dir, "*_*", "*.pdf")], { stdio: "inherit" })
  console.log("PDF LAYOUT GATE: PASS (" + dir + ")")
} catch {
  console.log("PDF LAYOUT GATE: FAIL — do not deploy. PDFs in " + dir)
  process.exit(1)
}
