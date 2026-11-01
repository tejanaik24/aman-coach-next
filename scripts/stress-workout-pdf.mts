// Run (bundle first, tsx can't load @react-pdf): writes N PDFs where Aman's 31 Oct split case lands at every page spot
import path from "node:path"
import fs from "node:fs"
import { renderToBuffer } from "@react-pdf/renderer"
import { PlanPdf } from "../src/lib/plan/pdf"
import type { PlanDoc } from "../src/lib/plan/types"
import seed from "../src/lib/plan/seed-aman.json" with { type: "json" }

const why = "Gentle aerobic preparation to elevate heart rate safely without generating muscular fatigue."
const day2 = {
  id: "d2", rest: false, title: "DAY 2: Lower Body - A", leftNote: "", rightNote: "", groups: {},
  rows: [
    { id: "w1", type: "warmup", kind: "cardio", name: "Cardio Warm Up: Recumbent Bike Or Incline TREADMILL walk", why, links: [], cues: [{ text: "Maintain steady cadence" }, { text: "RPM around 110-130" }, { text: "Relax shoulders and breathe deep" }], cardioMinutes: 10, cardioMachine: "Bike", sets: "10 min · Bike" },
    { id: "w2", type: "warmup", kind: "stretch", name: "Dynamic Stretchings (Lower Body)", why: "Dynamic mobility primes hips and hamstrings.", links: [{ label: "Video", url: "https://youtu.be/x" }], cues: [{ text: "Perform controlled leg swings, walking knee hugs and hip openers" }], restSec: 60, sets: "10-15 reps each" },
    { id: "w3", type: "warmup", kind: "stretch", name: "Cat & Camel", why: "Gently mobilizes the entire spinal column through flexion and extension without axial loading.", links: [{ label: "Video", url: "https://youtu.be/y" }], cues: [{ text: "On hands and knees, slowly round spine up toward ceiling tucking chin" }, { text: "Smoothly reverse by sinking belly toward floor and looking up" }], sets: "10-15 reps each" },
  ],
}
const base = JSON.parse(JSON.stringify(seed.workout))
const day1 = base.days.find((d: { rest: boolean }) => !d.rest)
for (const r of day1.rows) if (r.type !== "banner") r.why = why
const out = process.env.OUTDIR!
;(async () => {
  // Grow day 1 one row at a time, plus a filler cue, so day 2 starts at ~every height on the page
  let n = 0
  for (let rows = 1; rows <= day1.rows.length; rows++) for (const extra of [0, 1, 2]) {
    const d1 = { ...day1, rows: day1.rows.slice(0, rows).map((r: { id: string; cues: unknown[] }, i: number) => (i === 0 ? { ...r, cues: [...r.cues, ...Array(extra).fill({ text: "Filler cue to shift the page by one line" })] } : r)) }
    const doc = {
      id: "t", coach_id: "c", client_id: null, kind: "workout", title: "T", period_start: null, period_end: null,
      is_template: false, sent_at: null, document_id: null, created_at: "", updated_at: "",
      data: { header: { show: false, rows: [], dates: [], measures: [] }, showRules: false, showWhy: true, markChanges: false, workout: { ...base, days: [d1, day2, d2copy(day2)] } },
    } as unknown as PlanDoc
    fs.writeFileSync(path.join(out, `s${String(n++).padStart(3, "0")}.pdf`), await renderToBuffer(PlanPdf({ doc, assetBase: path.resolve("public") })))
  }
  console.log("wrote", n)
})()
function d2copy(d: typeof day2) { return { ...d, id: "d3", title: "DAY 3: Lower Body - B", rows: d.rows.map((r) => ({ ...r, id: r.id + "b" })) } }
