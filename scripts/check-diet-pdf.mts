// Run: npx.mts scripts/check-diet-pdf.tsx  (Aman 31 Oct: shop links on foods, "---" = new PDF page)
import assert from "node:assert"
import path from "node:path"
import { renderToBuffer } from "@react-pdf/renderer"
import { PlanPdf } from "../src/lib/plan/pdf"
import { lineLink, setLineLink, type PlanDoc } from "../src/lib/plan/types"
import seed from "../src/lib/plan/seed-aman.json" with { type: "json" }

assert.equal(setLineLink("30g Whey", "amzn.in/x"), "[30g Whey](https://amzn.in/x)")
assert.equal(lineLink("[30g Whey](https://amzn.in/x)"), "https://amzn.in/x")
assert.equal(setLineLink("[30g Whey](https://amzn.in/x)", ""), "30g Whey")
assert.equal(setLineLink("[30g *Whey*](https://a.in)", "https://b.in"), "[30g *Whey*](https://b.in)")

const diet = JSON.parse(JSON.stringify(seed.diet))
diet.plans[0].rows.find((r: { type: string }) => r.type === "meal").items.unshift({ text: setLineLink("30g Whey", "https://example.com/whey") })
const doc = (rules: string) =>
  ({
    id: "t", coach_id: "c", client_id: null, kind: "diet", title: "Test", period_start: null, period_end: null,
    is_template: false, sent_at: null, document_id: null, created_at: "", updated_at: "",
    data: { header: { show: false, rows: [], dates: [], measures: [] }, showRules: true, markChanges: false, diet: { ...diet, rules } },
  }) as unknown as PlanDoc
const pages = (b: Buffer) => (b.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length

;(async () => {
  const base = path.resolve("public")
  const a = await renderToBuffer(PlanPdf({ doc: doc(diet.rules), assetBase: base }))
  const b = await renderToBuffer(PlanPdf({ doc: doc(diet.rules.replace("3. MEASURING FOODS:", "---\n3. MEASURING FOODS:")), assetBase: base }))
  assert.ok(a.toString("latin1").includes("example.com/whey"), "food link missing from PDF")
  console.log("pages without ---:", pages(a), " with ---:", pages(b))
  assert.ok(pages(b) > pages(a), "--- should start a new page")
  // Aman's way: Enter 3 times before the section
  const c = await renderToBuffer(PlanPdf({ doc: doc(diet.rules.replace("3. MEASURING FOODS:", "\n\n\n3. MEASURING FOODS:")), assetBase: base }))
  assert.equal(pages(c), pages(b), "Enter 3 times should act like ---")
  if (process.env.OUTDIR) {
    const fs = await import("node:fs")
    fs.writeFileSync(path.join(process.env.OUTDIR, "a.pdf"), a)
    fs.writeFileSync(path.join(process.env.OUTDIR, "b.pdf"), b)
  }
  console.log("OK")
})()
