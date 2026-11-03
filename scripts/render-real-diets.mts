// Run: npx esbuild scripts/render-real-diets.mts --bundle --platform=node --format=esm --packages=external --jsx=automatic --outfile=<tmp>.mjs, then node <tmp>.mjs <plans.json> <outdir>  (renders real plan_docs rows to PDFs, read-only)
import fs from "node:fs"
import path from "node:path"
import { renderToBuffer } from "@react-pdf/renderer"
import { PlanPdf } from "../src/lib/plan/pdf"
import type { PlanDoc } from "../src/lib/plan/types"

const [src, out] = process.argv.slice(2)
const docs = JSON.parse(fs.readFileSync(src, "utf8")) as PlanDoc[]
;(async () => {
  for (const d of docs) {
    if (!d.data?.diet?.plans?.length && !d.data?.workout) continue
    const buf = await renderToBuffer(PlanPdf({ doc: d, assetBase: path.resolve("public") }))
    const f = path.join(out, `${d.id.slice(0, 8)}.pdf`)
    fs.writeFileSync(f, buf)
    console.log("ok", f, buf.length)
  }
})()
