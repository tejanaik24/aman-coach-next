// Run: npx tsx scripts/check-workout-pdf.mts  (Aman 1 Nov: HIIT, custom text, header notes, no split rows)
import assert from "node:assert"
import path from "node:path"
import fs from "node:fs"
import { renderToBuffer } from "@react-pdf/renderer"
import { PlanPdf } from "../src/lib/plan/pdf"
import { schemeText, hiitMoves, type PlanDoc, type WorkoutRow } from "../src/lib/plan/types"
import seed from "../src/lib/plan/seed-aman.json" with { type: "json" }

assert.equal(hiitMoves("HIIT: Jumping Jacks - High Knees - Butt Kicks"), 3)
const hiit = { name: "HIIT: Jumping Jacks - High Knees - Butt Kicks", kind: "hiit", workingSets: 1, hiitWorkSec: 30 } as WorkoutRow
assert.equal(schemeText(hiit), "1 × 30 - 30 - 30 Seconds Each")
assert.equal(schemeText({ kind: "cardio", cardioMinutes: 5, cardioMachine: "" }), "5 min")

const workout = JSON.parse(JSON.stringify(seed.workout))
const day = workout.days.find((d: { rest: boolean }) => !d.rest)
// His new plans carry a "Why" line on most rows (taller rows = the page-split case he saw)
for (const d of workout.days) for (const r of d.rows) if (r.type !== "banner") r.why = "Gentle aerobic preparation to elevate heart rate safely without generating muscular fatigue."
// Aman's exact row from his video: cardio kind, custom text ON
day.rows.splice(1, 0,
  { id: "c1", type: "warmup", kind: "cardio", name: "HIIT: Jumping Jacks - High Knees - Butt Kicks", links: [], cues: [], cardioMinutes: 5, cardioMachine: "Outdoor", custom: true, customSets: "1 × 30 - 30 - 30 Seconds Each", sets: "1 × 30 - 30 - 30 Seconds Each" },
  { id: "h1", type: "warmup", kind: "hiit", name: "HIIT: Burpees - Mountain Climbers", links: [], cues: [], workingSets: 3, hiitWorkSec: 40, restSec: 60, sets: schemeText({ kind: "hiit", name: "HIIT: Burpees - Mountain Climbers", workingSets: 3, hiitWorkSec: 40 }) },
)
const doc = {
  id: "t", coach_id: "c", client_id: null, kind: "workout", title: "Test", period_start: null, period_end: null,
  is_template: false, sent_at: null, document_id: null, created_at: "", updated_at: "",
  data: { header: { show: true, rows: [{ label: "Client's Name", value: "Test" }], dates: [], measures: [] }, showRules: true, showWhy: true, markChanges: false, workout },
} as unknown as PlanDoc

;(async () => {
  const buf = await renderToBuffer(PlanPdf({ doc, assetBase: path.resolve("public") }))
  if (process.env.OUTDIR) fs.writeFileSync(path.join(process.env.OUTDIR, "workout.pdf"), buf)
  console.log("OK, bytes", buf.length)
})()
