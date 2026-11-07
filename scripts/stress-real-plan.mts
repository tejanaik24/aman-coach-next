// Pushes a real plan's content down line by line (extra bullets in the diet rules) and renders each variant,
// so every block (cardio band, stat cards, meals, closing) gets tried at every spot near a page end.
// Run: esbuild bundle (see render-real-diets.mts), then node <bundle> <plans.json> <idPrefix> <outdir> [maxLines]
import fs from "node:fs"
import path from "node:path"
import { renderToBuffer } from "@react-pdf/renderer"
import { PlanPdf } from "../src/lib/plan/pdf"
import type { PlanDoc } from "../src/lib/plan/types"

const [src, id, out, max = "45"] = process.argv.slice(2)
const base = (JSON.parse(fs.readFileSync(src, "utf8")) as PlanDoc[]).find((d) => d.id.startsWith(id))!
;(async () => {
  for (let n = 0; n <= Number(max); n++) {
    const d = structuredClone(base)
    const extra = Array.from({ length: n }, (_, i) => `- Extra test line number ${i + 1} to push content`).join("\n")
    if (d.data.diet) d.data.diet.rules = (d.data.diet.rules ?? "") + (n ? "\n" + extra : "")
    else if (d.data.workout) d.data.workout.rules = (d.data.workout.rules ?? "") + (n ? "\n" + extra : "")
    // 2nd pass: grow the water row (last thing before the cardio band) word by word = fine steps at the page end
    const words = Number(process.env.WATER_WORDS_STEP ?? 0) * n
    if (words && d.data.diet) {
      d.data.diet.rules = base.data.diet?.rules ?? ""
      d.data.diet.water = (base.data.diet?.water ?? "4 - 5") + " extra".repeat(words)
    }
    const buf = await renderToBuffer(PlanPdf({ doc: d, assetBase: path.resolve("public") }))
    fs.writeFileSync(path.join(out, `${id}-${String(n).padStart(2, "0")}.pdf`), buf)
  }
  console.log("rendered", Number(max) + 1)
})()
