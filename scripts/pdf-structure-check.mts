// PDF STRUCTURE RULE (root cause of the squashed-PDF bugs, Aman 31 Oct - 7 Nov):
// react-pdf squashes an unbreakable block (wrap={false}) that sits inside a breakable View instead of moving it
// to the next page. Rule: every unbreakable block must be a direct child of <Page> (fragments are fine) or sit
// inside another unbreakable block. This walks the real element tree of real plans (+ samples using every
// feature) and lists every violation. Part of `npm run check:pdf`. Exit 1 = violation = do not deploy.
import fs from "node:fs"
import path from "node:path"
import { Fragment, isValidElement, type ReactNode, type ReactElement } from "react"
import { PlanPdf } from "../src/lib/plan/pdf"
import type { PlanDoc } from "../src/lib/plan/types"

const SAFE = "(inside an unbreakable block)"
type Hit = { where: string; path: string }
const hits = new Map<string, Hit>()

function name(el: ReactElement): string {
  const t = el.type as unknown
  if (typeof t === "string") return t.charAt(0) + t.slice(1).toLowerCase() // react-pdf primitives: "VIEW" -> "View"
  if (t === Fragment) return "Fragment"
  const f = t as { displayName?: string; name?: string }
  return f.displayName || f.name || "?"
}

function walk(node: ReactNode, chain: string[], breakableAncestor: string | null) {
  if (Array.isArray(node)) return node.forEach((n) => walk(n, chain, breakableAncestor))
  if (!isValidElement(node)) return
  const el = node as ReactElement<Record<string, unknown>>
  const n = name(el)
  const p = el.props
  // expand our own function components (react-pdf primitives are strings)
  if (typeof el.type === "function") return walk((el.type as (props: unknown) => ReactNode)(p), [...chain, n], breakableAncestor)
  if (n === "Page") return walk(p.children as ReactNode, ["Page"], null)
  if (n === "Text" || n === "Image" || n === "Svg" || n === "Link") return
  if (n === "View") {
    if (p.fixed) return
    const unbreakable = p.wrap === false
    const label = [...chain, unbreakable ? "View[nowrap]" : "View"].slice(-6).join(" > ")
    if (unbreakable) {
      if (breakableAncestor && breakableAncestor !== SAFE) hits.set(breakableAncestor + " || " + label, { where: breakableAncestor, path: label })
      return walk(p.children as ReactNode, [...chain, "View[nowrap]"], SAFE) // inside nowrap the whole thing moves: ok
    }
    if (breakableAncestor === SAFE) return walk(p.children as ReactNode, [...chain, "View"], SAFE)
    return walk(p.children as ReactNode, [...chain, "View"], breakableAncestor ?? [...chain, "View"].slice(-4).join(" > "))
  }
  walk(p.children as ReactNode, [...chain, n], breakableAncestor)
}

const docs = JSON.parse(fs.readFileSync(process.argv[2], "utf8")) as PlanDoc[]
// + Aman's two starter templates with a rules text using EVERY feature (band, short + long numbered card,
// sub-heading, chip list, callout, numbered line, page break) so a feature no real plan uses yet is checked too
const seedJson = JSON.parse(fs.readFileSync("src/lib/plan/seed-aman.json", "utf8"))
const header = {
  show: true,
  rows: [{ label: "Name", value: "Test" }, { label: "Age", value: "30" }],
  dates: ["1/11", "8/11"],
  measures: [{ label: "Weight (kg)", values: ["80", "79"] }],
}
const allRules = [
  "*GENERAL RULES*", "1. SHORT SECTION:", "- one line rule here", "2. LONG SECTION:",
  ...Array.from({ length: 14 }, (_, i) => `- long section rule number ${i + 1} with words`),
  "3. VEGETABLES:", "- Avoid:", "- Broccoli", "- Spinach", "- Carrot", "- Green Peas (use less)", "- Beans", "- Cabbage", "- Okra",
  "NOTE: callout text here", "1. numbered plain line", "---", "*SECOND BAND*", "- after a page break",
].join("\n")
const base = { id: "seed0000", title: "seed", kind: "workout", period_start: null, period_end: null } as unknown as PlanDoc
docs.push(
  { ...base, id: "seedwork", data: { header, showRules: true, showWhy: true, markChanges: false, workout: { ...seedJson.workout, rules: allRules } } } as PlanDoc,
  {
    ...base,
    id: "seeddiet",
    kind: "diet",
    data: { header, showRules: true, markChanges: false, diet: { ...seedJson.diet, rules: allRules, cardio: seedJson.diet.cardio ?? "*CARDIO*\n- 8000 steps per day" } },
  } as PlanDoc,
)
// + every "Start on new page" switch on, stacked with Enter x3 / --- breaks (Aman 7 Nov: no blank pages)
const sd = docs[docs.length - 1]
docs.push({
  ...sd,
  id: "seedpage",
  data: {
    ...sd.data,
    newPage: { rules: true, cardio: true, closing: true, ...Object.fromEntries(sd.data.diet!.plans.map((p) => ["diet:" + p.id, true])) },
    diet: { ...sd.data.diet!, rules: sd.data.diet!.rules + "\n\n\n", cardio: "---\n\n\n" + sd.data.diet!.cardio },
  },
} as PlanDoc)
fs.writeFileSync(process.argv[3] ?? path.join(path.dirname(process.argv[2]), "with-samples.json"), JSON.stringify(docs))
for (const d of docs) walk(PlanPdf({ doc: { ...d, data: { ...d.data, showRules: true } }, assetBase: path.resolve("public") }), [], null)
for (const h of hits.values()) console.log("VIOLATION  breakable:", h.where, "\n           contains:", h.path)
console.log(hits.size ? `${hits.size} structure violation(s)` : `structure OK (${docs.length} plans): no unbreakable block inside a breakable box`)
process.exit(hits.size ? 1 : 0)
