// Aman's plan PDF. Same structure as his Google Docs plans (header table, rules pages,
// day tables / meal tables, red banners, linked products and videos), cleaner look.
import { Document, Page, View, Text, Link, Image, Font, StyleSheet, Svg, Polygon, pdf } from "@react-pdf/renderer"
import type { Style } from "@react-pdf/types"
import { Fragment, isValidElement, type ReactNode } from "react"
import { format } from "date-fns"
import {
  tokenize,
  calcAge,
  cardioBpm,
  type PlanDoc,
  type PlanDocData,
  type WorkoutDay,
  type WorkoutRow,
  type DietPlan,
  type DietRow,
  MACRO_FIELDS,
} from "./types"
import exerciseDb from "./exercise-db.json"

/** Same text as the first training day in seed-aman.json */
const STANDARD_LEFT_NOTE = "*EXCEPT 1ST SET, TRAIN NEAR TO FAILURE IN ALL SETS/EXERCISES*"
const STANDARD_RIGHT_NOTE = "*It's OK to Increase/Decrease Reps depending upon your strength & reaching failure*"

const C = {
  ink: "#16130F",
  soft: "#4A443C",
  mute: "#8A8378",
  rule: "#E6DFD3",
  paper: "#FFFDF8",
  tint: "#FBF3E7",
  band: "#0B0B0B",
  orange: "#E8590C",
  red: "#D92D20",
  link: "#B4470B",
}

let fontsReady = false
function registerFonts(assetBase: string) {
  if (fontsReady) return
  const base = assetBase + "/fonts/plan/"
  Font.register({
    family: "Fraunces",
    fonts: [
      { src: base + "Fraunces-Bold.ttf", fontWeight: 700 },
      { src: base + "Fraunces-SemiBoldItalic.ttf", fontWeight: 600, fontStyle: "italic" },
    ],
  })
  Font.register({
    family: "DMSans",
    fonts: [
      { src: base + "DMSans-Regular.ttf", fontWeight: 400 },
      { src: base + "DMSans-SemiBold.ttf", fontWeight: 600 },
      { src: base + "DMSans-Bold.ttf", fontWeight: 700 },
      { src: base + "DMSans-Italic.ttf", fontWeight: 400, fontStyle: "italic" },
      { src: base + "DMSans-BoldItalic.ttf", fontWeight: 700, fontStyle: "italic" },
    ],
  })
  // Aman 1 Nov: "change font, increase size". Body text of the plan; DMSans kept registered for safety.
  Font.register({
    family: "Jakarta",
    fonts: [
      { src: base + "PlusJakartaSans-Regular.ttf", fontWeight: 400 },
      { src: base + "PlusJakartaSans-SemiBold.ttf", fontWeight: 600 },
      { src: base + "PlusJakartaSans-Bold.ttf", fontWeight: 700 },
      { src: base + "PlusJakartaSans-Italic.ttf", fontWeight: 400, fontStyle: "italic" },
      { src: base + "PlusJakartaSans-BoldItalic.ttf", fontWeight: 700, fontStyle: "italic" },
    ],
  })
  Font.registerHyphenationCallback((w) => [w])
  fontsReady = true
}

const s = StyleSheet.create({
  page: {
    backgroundColor: C.paper,
    paddingTop: 34,
    paddingBottom: 52,
    paddingHorizontal: 34,
    fontFamily: "Jakarta",
    fontSize: 9.5,
    color: C.ink,
    lineHeight: 1.38,
  },
  band: {
    backgroundColor: C.band,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    marginBottom: 16,
  },
  logo: { width: 66, height: 66, marginRight: 16 },
  bandTitle: {
    fontFamily: "Fraunces",
    fontStyle: "italic",
    fontWeight: 600,
    fontSize: 26,
    color: "#FFFFFF",
    lineHeight: 1.1,
  },
  bandTag: { color: C.orange, fontWeight: 700, fontSize: 10, letterSpacing: 1.6, marginTop: 4 },
  bandPeriod: { color: "#BDB6AA", fontSize: 9.5, marginTop: 3 },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 34,
    right: 34,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.6,
    borderTopColor: C.rule,
    paddingTop: 6,
    fontSize: 8,
    color: C.mute,
    // react-pdf re-resolves lineHeight of a fixed (every-page) element on each page, multiplying it by fontSize again,
    // so the inherited 1.38 grew page by page and crashed 12-page plans (Aman 1 Nov, Ramya's workout). "" is the
    // only value it leaves alone; it also stops the page's lineHeight from being inherited here.
    lineHeight: "",
  },
  h2: { fontFamily: "Fraunces", fontStyle: "italic", fontWeight: 600, fontSize: 17, color: C.orange, marginBottom: 8 },
  card: { borderWidth: 0.8, borderColor: C.rule, borderRadius: 8, marginBottom: 12, overflow: "hidden" },
  infoGrid: { flexDirection: "row", flexWrap: "wrap" },
  infoCell: {
    width: "50%",
    flexDirection: "row",
    borderBottomWidth: 0.6,
    borderBottomColor: C.rule,
    paddingVertical: 5,
    paddingHorizontal: 8,
  },
  // 3 Nov: value got 48% and "28/12/2026 (Present Pending)" broke mid-phrase; labels fit in 40%
  infoLabel: { width: "40%", color: C.mute, fontSize: 8.5, paddingRight: 6 },
  infoValue: { width: "60%", fontWeight: 700 },
  th: {
    backgroundColor: C.band,
    color: "#FFFFFF",
    fontWeight: 700,
    fontSize: 9.5,
    letterSpacing: 0.8,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  tr: { flexDirection: "row", borderTopWidth: 0.6, borderTopColor: C.rule },
  td: { paddingVertical: 10, paddingHorizontal: 12 },
  // 3 Nov: diet rows were "too empty" after the 1 Nov bigger type; tighter than workout rows, still airy
  mealTd: { paddingVertical: 7 },
  dayHead: { flexDirection: "row", alignItems: "baseline", marginBottom: 10, marginTop: 10 },
  dayNo: { color: C.orange, fontWeight: 700, fontSize: 10, letterSpacing: 1.6, marginRight: 8 },
  dayTitle: { fontFamily: "Fraunces", fontStyle: "italic", fontWeight: 600, fontSize: 21 },
  note: { color: C.red, fontSize: 9, fontWeight: 600, letterSpacing: 0, marginTop: 3, lineHeight: 1.4 },
  banner: {
    backgroundColor: C.tint,
    color: C.red,
    fontWeight: 700,
    textAlign: "center",
    paddingVertical: 5,
    paddingHorizontal: 8,
    fontSize: 9,
  },
  num: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: C.orange,
    color: "#FFFFFF",
    fontSize: 9.5,
    fontWeight: 700,
    textAlign: "center",
    paddingTop: 3,
    marginRight: 7,
  },
  numGroup: {
    width: 24,
    height: 20,
    borderRadius: 10,
    backgroundColor: C.orange,
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: 700,
    textAlign: "center",
    paddingTop: 3,
    marginRight: 7,
  },
  exName: { fontWeight: 700, fontSize: 12, lineHeight: 1.3 },
  pill: {
    borderWidth: 0.8,
    borderColor: C.link,
    borderRadius: 9,
    paddingVertical: 2.5,
    paddingHorizontal: 8,
    marginRight: 5,
    marginTop: 6,
    fontSize: 8.5,
    color: C.link,
    fontWeight: 700,
    textDecoration: "none",
  },
  bullet: { flexDirection: "row", marginTop: 2 },
  // Rules / cardio pages
  rulesBand: { backgroundColor: C.band, borderRadius: 10, paddingVertical: 14, paddingHorizontal: 16, marginTop: 4, marginBottom: 12 },
  rulesBandTitle: { fontFamily: "Fraunces", fontStyle: "italic", fontWeight: 600, fontSize: 19, color: "#FFFFFF", lineHeight: 1.15 },
  rulesBandBar: { width: 36, height: 3, borderRadius: 2, backgroundColor: C.orange, marginTop: 7 },
  ruleCard: { borderWidth: 0.8, borderColor: C.rule, borderRadius: 8, marginBottom: 10, backgroundColor: "#FFFFFF" },
  ruleCardHead: { flexDirection: "row", alignItems: "center", backgroundColor: C.tint, borderTopLeftRadius: 8, borderTopRightRadius: 8, paddingVertical: 7, paddingHorizontal: 12, marginBottom: 6 },
  ruleNum: { width: 20, height: 20, borderRadius: 10, backgroundColor: C.orange, color: "#FFFFFF", fontSize: 9.5, fontWeight: 700, textAlign: "center", paddingTop: 3.5, marginRight: 9 },
  ruleCardTitle: { flex: 1, fontWeight: 700, fontSize: 10.5, letterSpacing: 0.9, color: C.ink },
  ruleBullet: { flexDirection: "row", marginTop: 4, fontSize: 10, lineHeight: 1.5 },
  ruleSub: { fontWeight: 700, fontSize: 9.5, color: C.orange, letterSpacing: 0.6, marginTop: 9, marginBottom: 1 },
  ruleCallout: { backgroundColor: C.tint, borderLeftWidth: 2.5, borderLeftColor: C.orange, borderRadius: 4, paddingVertical: 6, paddingHorizontal: 9, marginTop: 7, fontSize: 10, lineHeight: 1.5 },
  chipGrid: { flexDirection: "row", flexWrap: "wrap", marginTop: 4 },
  chip: { width: "33.33%", flexDirection: "row", paddingVertical: 2.5, paddingRight: 6, fontSize: 10 },
  statCard: { flexDirection: "row", alignItems: "stretch", borderWidth: 0.8, borderColor: C.rule, borderRadius: 8, marginBottom: 8, backgroundColor: "#FFFFFF" },
  statLeft: { width: 92, backgroundColor: C.tint, borderTopLeftRadius: 8, borderBottomLeftRadius: 8, alignItems: "center", justifyContent: "center", paddingVertical: 10, paddingHorizontal: 6 },
  statValue: { fontFamily: "Fraunces", fontWeight: 700, fontSize: 19, color: C.orange, lineHeight: 1.05, textAlign: "center" },
  statUnit: { fontSize: 7.5, fontWeight: 700, letterSpacing: 1.4, color: C.soft, marginTop: 3 },
  statText: { flex: 1, paddingVertical: 9, paddingHorizontal: 11, fontSize: 10, lineHeight: 1.5, color: C.ink },
  dot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: C.orange, marginTop: 5, marginRight: 6 },
  sets: { fontWeight: 700, textAlign: "center", fontSize: 11.5, lineHeight: 1.4 },
  setMetaPill: {
    fontSize: 8.5,
    fontWeight: 700,
    color: C.soft,
    backgroundColor: "#F3EFE9",
    borderWidth: 0.5,
    borderColor: C.rule,
    borderRadius: 4,
    paddingVertical: 1,
    paddingHorizontal: 4,
    marginHorizontal: 1.5,
    marginTop: 2,
  },
})

/** *red* and [label](url) inside any text. forceRed = changed since the copied plan. */
function Rich({ text, forceRed, style }: { text: string; forceRed?: boolean; style?: Style | Style[] }) {
  return (
    <Text style={style}>
      {tokenize(text).map((t, i) => {
        const color = t.red || forceRed ? C.red : undefined
        if (t.url)
          return (
            <Link key={i} src={t.url} style={{ color: color ?? C.link, textDecoration: "underline" }}>
              {t.text}
            </Link>
          )
        return (
          <Text key={i} style={color ? { color } : undefined}>
            {t.text}
          </Text>
        )
      })}
    </Text>
  )
}

function Bullets({
  lines,
  changed,
}: {
  lines: { text: string; key: string }[]
  changed: (k: string, t: string) => boolean
}) {
  return (
    <>
      {lines.map((l) => (
        <View key={l.key} style={s.bullet} wrap={false}>
          <View style={s.dot} />
          <Rich text={l.text} forceRed={changed(l.key, l.text)} style={{ flex: 1, color: C.soft }} />
        </View>
      ))}
    </>
  )
}

/** "*CARDIO, STEPS & BREATHING*" = page title band. */
function RulesBand({ text }: { text: string }) {
  return (
    <View style={s.rulesBand}>
      <Text style={s.rulesBandTitle}>{text}</Text>
      <View style={s.rulesBandBar} />
    </View>
  )
}

/** First "56000 Steps" / "90 minutes" / "130-140 bpm" in a cardio line, shown big on its card. */
function cardioStat(t: string): { value: string; unit: string } | null {
  const m = t.match(/(\d[\d,.]*(?:\s*-\s*\d[\d,.]*)?)\s*(steps|minutes|mins?|bpm)\b/i)
  if (!m) return null
  const per = /per\s+week/i.test(t) ? " / WEEK" : /every\s*day|per\s+day|daily/i.test(t) ? " / DAY" : ""
  return { value: m[1].replace(/\s+/g, ""), unit: m[2].toUpperCase() + per }
}

type RuleLine = { t: string; i: number }
const isTitleLine = (t: string) => /^\*[^*]+\*$/.test(t) && t === t.toUpperCase()
const isSectionLine = (t: string) => /^(\d+)\.\s*(.+:)$/.test(t)
// Aman 31 Oct: "---" alone on a line = start a new PDF page
const isBreakLine = (t: string) => /^-{3,}$/.test(t)
/** marker in the PDF item list: start a real new page here (see toPages) */
const PAGE = { page: true } as const
type Item = ReactNode | typeof PAGE
// Short name like "Broccoli" or "Green Peas (use less)": 3 words or fewer outside brackets
const isChip = (t: string) =>
  t.startsWith("- ") && !t.endsWith(":") && t.slice(2).replace(/\([^)]*\)/g, "").trim().split(/\s+/).length <= 3

/**
 * Markdown-lite rules page (same text Aman edits): "*CAPS*" alone = title band, "1. TITLE:" = numbered
 * section card, "- " bullet, a bullet ending ":" = sub-heading, 4+ short bullets in a row = chip grid,
 * "LABEL: text" = callout. variant "cardio" turns each bullet into a stat card.
 */
function rulesItems({
  md,
  variant,
  big,
  box,
  heading,
  newPage,
  isChanged,
  k: key,
}: {
  /** key prefix: pieces of several sections share one page list */
  k: string
  md: string
  variant?: "cardio"
  big?: boolean
  /** tinted side-bar box drawn around every piece (Important Points), instead of one breakable wrapper */
  box?: boolean
  heading?: ReactNode
  /** Aman 7 Nov: "Start on new page" switch in the editor */
  newPage?: boolean
  /** Aman 5 Dec: a line changed since the copied plan prints red (cardio section) */
  isChanged?: (t: string) => boolean
}) {
  // A "*CAPS*" line straight after an unfinished bullet is the rest of that bullet
  // (old text had "*DIGITAL FOOD*\n*WEIGHING SCALE.*" split over two lines).
  const lines: RuleLine[] = []
  let blanks = 0
  md.split("\n").forEach((l, i) => {
    const t = l.trim()
    if (!t) return void blanks++
    // Aman 31 Oct: he pressed Enter to push the next section down. Enter 3 times (2+ empty lines) = new page.
    // (also at the very start: Aman 7 Nov pressed Enter above CARDIO and nothing happened)
    if (blanks >= 2) lines.push({ t: "---", i: -i })
    blanks = 0
    const prev = lines[lines.length - 1]
    if (prev && prev.t.startsWith("- ") && !/[.:!?)]$/.test(prev.t) && /^\*[^*]+\*$/.test(t)) prev.t += " " + t
    else lines.push({ t, i })
  })

  // a break before any text = this section starts on a new page (same as the switch; never two breaks = blank page)
  let startBreak = !!newPage
  while (lines.length && isBreakLine(lines[0].t)) {
    lines.shift()
    startBreak = true
  }

  // ROOT RULE (Aman 31 Oct - 7 Nov, 5 squashed PDFs): react-pdf squashes an unbreakable block that sits inside a
  // breakable View instead of moving it to the next page. So this returns a FLAT list of pieces; each piece is
  // one unbreakable View placed straight on the page. A heading/band always travels inside its first piece.
  // Enforced by scripts/pdf-structure-check.mts (npm run check:pdf).
  const pieces: { node: ReactNode; brk?: boolean; style?: Style }[] = []
  let lead: ReactNode = heading ?? null // band / heading waiting to be glued to the next piece
  const add = (node: ReactNode, style?: Style) => {
    pieces.push({ node: lead ? <>{lead}{node}</> : node, style })
    lead = null
  }
  const cardSide: Style = { borderLeftWidth: 0.8, borderRightWidth: 0.8, borderColor: C.rule, backgroundColor: "#FFFFFF", paddingHorizontal: 12 }
  let k = 0
  while (k < lines.length) {
    const { t } = lines[k]
    if (isBreakLine(t)) {
      if (lead) add(null)
      if (!pieces[pieces.length - 1]?.brk) pieces.push({ node: null, brk: true })
      k++
      continue
    }
    if (isTitleLine(t)) {
      if (lead) add(null)
      lead = <RulesBand text={t.slice(1, -1).trim()} />
      k++
      continue
    }
    const sec = t.match(/^(\d+)\.\s*(.+:)$/)
    if (sec) k++
    // Body runs until the next section or title
    const body: RuleLine[] = []
    while (k < lines.length && !isSectionLine(lines[k].t) && !isTitleLine(lines[k].t) && !isBreakLine(lines[k].t)) body.push(lines[k++])
    const parts = ruleBody(body, variant, big, isChanged)
    if (!sec) {
      parts.forEach((p) => add(p))
      continue
    }
    const head = (
      <View style={s.ruleCardHead}>
        <Text style={s.ruleNum}>{sec[1]}</Text>
        <Rich text={sec[2].replace(/:$/, "")} style={s.ruleCardTitle} />
      </View>
    )
    if (parts.length <= 1) {
      add(
        <View style={s.ruleCard}>
          {head}
          <View style={{ paddingHorizontal: 12, paddingBottom: 9 }}>{parts}</View>
        </View>,
      )
      continue
    }
    // Card drawn in slices (top / sides / bottom) so it can break between lines like the diet table
    add(
      <View style={[s.ruleCard, { marginBottom: 0, borderBottomWidth: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }]}>
        {head}
        <View style={{ paddingHorizontal: 12 }}>{parts[0]}</View>
      </View>,
    )
    parts.slice(1).forEach((p, j, rest) =>
      add(
        p,
        j === rest.length - 1
          ? { ...cardSide, borderBottomWidth: 0.8, borderBottomLeftRadius: 8, borderBottomRightRadius: 8, paddingBottom: 9, marginBottom: 10 }
          : cardSide,
      ),
    )
  }
  if (lead) add(null)
  if (startBreak && pieces.length) pieces.unshift({ node: null, brk: true })

  return pieces.map((p, j) => {
        if (p.brk) return PAGE
        let style: Style | Style[] | undefined = p.style
        let node = p.node
        if (box) {
          // box style goes on the outer piece, the card slice style on an inner View (both kept)
          if (p.style) node = <View style={p.style}>{p.node}</View>
          const first = j === 0 || !!pieces[j - 1].brk
          const last = j === pieces.length - 1 || !!pieces[j + 1].brk
          style = [
            { backgroundColor: C.tint, borderLeftWidth: 3, borderLeftColor: C.orange, paddingHorizontal: 12 },
            first ? { borderTopRightRadius: 6, paddingTop: 12 } : {},
            last ? { borderBottomRightRadius: 6, paddingBottom: 12, marginBottom: 12 } : {},
          ]
        }
        return (
          <View key={key + j} wrap={false} style={style}>
            {node}
          </View>
        )
      })
}

function ruleBody(lines: RuleLine[], variant?: "cardio", big?: boolean, isChanged?: (t: string) => boolean): ReactNode[] {
  const bulletStyle = big ? [s.ruleBullet, { fontSize: 11.5, lineHeight: 1.5, marginTop: 6 }] : s.ruleBullet
  const out: ReactNode[] = []
  const subs = new Set<number>()
  let k = 0
  while (k < lines.length) {
    const { t, i } = lines[k]
    const isBullet = t.startsWith("- ")
    const text = isBullet ? t.slice(2) : t

    // Run of short names (vegetable list etc.) → 3-column chips
    if (variant !== "cardio" && isChip(t)) {
      let j = k
      while (j < lines.length && isChip(lines[j].t)) j++
      if (j - k >= 4) {
        // one row of 3 = one piece, so a long list breaks between rows instead of squashing
        const chips = lines.slice(k, j)
        for (let r = 0; r < chips.length; r += 3)
          out.push(
            <View key={chips[r].i} style={[s.chipGrid, r ? { marginTop: 0 } : {}]}>
              {chips.slice(r, r + 3).map((c) => (
                <View key={c.i} style={s.chip}>
                  <View style={s.dot} />
                  <Rich text={c.t.slice(2)} style={{ flex: 1 }} />
                </View>
              ))}
            </View>,
          )
        k = j
        continue
      }
    }
    k++

    if (isBullet && text.endsWith(":")) {
      subs.add(out.length)
      out.push(<Rich key={i} text={text} style={s.ruleSub} />)
    } else if (isBullet && variant === "cardio") {
      const st = cardioStat(text)
      out.push(
        <View key={i} style={s.statCard} wrap={false}>
          <View style={s.statLeft}>
            {st ? (
              <>
                <Text style={s.statValue}>{st.value}</Text>
                <Text style={s.statUnit}>{st.unit}</Text>
              </>
            ) : (
              <Text style={[s.statUnit, { color: C.orange, fontSize: 9, marginTop: 0 }]}>
                {/bicycl|bike|elliptical|jog|walk|swim/i.test(text) ? "HOW" : "NOTE"}
              </Text>
            )}
          </View>
          <Rich text={text} forceRed={isChanged?.(t)} style={s.statText} />
        </View>,
      )
    } else if (isBullet) {
      out.push(
        <View key={i} style={bulletStyle} wrap={false}>
          <View style={s.dot} />
          <Rich text={text} style={{ flex: 1 }} />
        </View>,
      )
    } else {
      const num = text.match(/^(\d+)\.\s*(.*)$/)
      const label = text.match(/^([A-Z][A-Z &/-]{3,}):\s*(.*)$/)
      if (num)
        out.push(
          <View key={i} style={bulletStyle} wrap={false}>
            <Text style={{ width: big ? 20 : 14, color: C.orange, fontWeight: 700 }}>{num[1]}.</Text>
            <Rich text={num[2]} style={{ flex: 1 }} />
          </View>,
        )
      else if (label)
        out.push(
          <View key={i} style={s.ruleCallout} wrap={false}>
            <Text style={{ color: C.orange, fontWeight: 700, letterSpacing: 0.8, fontSize: 9 }}>{label[1]}</Text>
            <Rich text={label[2]} style={{ marginTop: 2 }} />
          </View>,
        )
      else out.push(<Rich key={i} text={text} forceRed={isChanged?.(t)} style={{ marginTop: 5 }} />)
    }
  }
  // a sub-heading ("Avoid:") never ends a page alone: it rides with the line under it
  const merged: ReactNode[] = []
  out.forEach((el, j) => {
    if (subs.has(j - 1)) merged[merged.length - 1] = <Fragment key={"m" + j}>{merged[merged.length - 1]}{el}</Fragment>
    else merged.push(el)
  })
  return merged
}

function Footer() {
  return (
    <View style={s.footer} fixed>
      {/* Plain text on purpose: react-pdf gives a Link in a fixed footer a broken, page-tall tap box that sat
          over the video links, so iPhones opened nothing for most of them. */}
      <Text>www.AmanKhuranaFitness.com</Text>
      <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
    </View>
  )
}

function Cover({ doc, logo }: { doc: PlanDoc; logo: string }) {
  const h = doc.data.header
  const w = doc.data.workout
  const period =
    doc.period_start && doc.period_end
      ? `${format(new Date(doc.period_start + "T00:00:00"), "d MMM")} – ${format(
          new Date(doc.period_end + "T00:00:00"),
          "d MMM yyyy",
        )}`
      : ""
  // Aman 26 Oct: no "Coaching Week" on the PDF (older plans still have the row saved)
  const filled = h.rows.filter((r) => r.value.trim() && !/coaching\s*week/i.test(r.label))
  // Aman 5 Nov: 9 check-in dates cut to "25/0" at the page edge. Many dates = slimmer label + tight cells.
  const many = h.dates.length > 5
  const mLabelW = many ? "20%" : "34%"
  const mCell = many ? { paddingHorizontal: 1, fontSize: h.dates.length > 8 ? 7.5 : 8.5, letterSpacing: 0 } : {}
  return (
    <>
      <View style={s.band}>
        <Image src={logo} style={s.logo} />
        <View style={{ flex: 1 }}>
          <Text style={s.bandTitle}>{doc.title || (doc.kind === "workout" ? "Workout Plan" : "Diet Plan")}</Text>
          {w?.tag ? <Text style={s.bandTag}>{(w.heading || "WORKOUT").toUpperCase()} · {w.tag.toUpperCase()}</Text> : null}
          {period ? <Text style={s.bandPeriod}>Period: {period}</Text> : null}
        </View>
      </View>
      {h.show && filled.length > 0 && (
        <View style={s.card} wrap={false}>
          <View style={s.infoGrid}>
            {filled.map((r, i) => {
              // odd count: last row spans the full width instead of leaving an empty half cell
              const full = i === filled.length - 1 && filled.length % 2 === 1
              return (
                <View key={i} style={full ? [s.infoCell, { width: "100%" }] : s.infoCell}>
                  {/* 19.4% of the full row = 40% of a half cell after padding, so values line up */}
                  <Text style={full ? [s.infoLabel, { width: "19.4%" }] : s.infoLabel}>{r.label}</Text>
                  {/* Aman typed runs of spaces to push words to a 2nd line (no Enter before 3 Nov) */}
                  <Text style={full ? [s.infoValue, { width: "80.6%" }] : s.infoValue}>
                    {r.value.replace(/[ \t]{2,}/g, " ").trim()}
                  </Text>
                </View>
              )
            })}
          </View>
        </View>
      )}
      {h.show && h.dates.length > 0 && (
        <View style={s.card} wrap={false}>
          <View style={{ flexDirection: "row" }}>
            <Text style={[s.th, { width: mLabelW }]}>MEASUREMENTS</Text>
            {h.dates.map((d, i) => (
              <Text key={i} style={[s.th, mCell, { flex: 1, textAlign: "center" }]}>
                {d}
              </Text>
            ))}
          </View>
          {h.measures.map((m, i) => (
            <View key={i} style={s.tr}>
              <Text style={[s.td, { width: mLabelW, color: C.mute }]}>{m.label}</Text>
              {h.dates.map((_, j) => (
                <Text
                  key={j}
                  style={[
                    s.td,
                    mCell,
                    {
                      flex: 1,
                      textAlign: "center",
                      fontWeight: 700,
                      color: j === h.dates.length - 1 ? C.orange : C.ink,
                    },
                  ]}
                >
                  {m.values[j] ?? ""}
                </Text>
              ))}
            </View>
          ))}
        </View>
      )}
    </>
  )
}

function makeChanged(d: PlanDocData) {
  return (key: string, text: string) => !!(d.markChanges && d.base && d.base[key] !== text)
}

/** Exercise Row supporting bracket for supersets, why line, and sets pills. */
function ExerciseRow({
  r,
  n,
  changed,
  showWhy,
  isGrouped,
  clientAge,
}: {
  r: WorkoutRow
  n: number | string
  changed: (k: string, t: string) => boolean
  showWhy?: boolean
  isGrouped?: boolean
  clientAge?: number
}) {
  if (r.type === "banner")
    return (
      <View style={s.tr} wrap={false}>
        <Rich text={r.name} forceRed style={[s.banner, { flex: 1 }]} />
      </View>
    )

  const warm = r.type === "warmup"
  const isCardio = r.kind === "cardio"

  // Sets text with target heart rate if cardio. Custom text wins (Aman 1 Nov: his "1 × 30 - 30 - 30" was ignored)
  let setsDisplay = r.sets
  if (r.kind === "hiit" && !r.custom && r.cardioZone) {
    setsDisplay = `${r.sets}
${cardioBpm(clientAge, r.cardioRestHr, r.cardioZone)}`
  } else if (isCardio && r.cardioMinutes && !r.custom) {
    const mach = r.cardioMachine ? ` · ${r.cardioMachine}` : ""
    const bpm = cardioBpm(clientAge, r.cardioRestHr, r.cardioZone)
    setsDisplay = `${r.cardioMinutes} min${mach}\n${bpm}`
  }

  return (
    <View
      style={[
        s.tr,
        warm ? { backgroundColor: C.tint } : {},
        isGrouped ? { borderLeftWidth: 3, borderLeftColor: C.orange } : {},
      ]}
      wrap={false}
    >
      <View style={[s.td, { width: "66%" }]}>
        <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
          {warm ? (
            <View style={[s.dot, { marginTop: 7, marginRight: 8 }]} />
          ) : typeof n === "string" ? (
            <Text style={s.numGroup}>{n}</Text>
          ) : (
            <Text style={s.num}>{n}</Text>
          )}
          <View style={{ flex: 1 }}>
            <Rich
              text={r.name}
              forceRed={changed(r.id + ":name", r.name)}
              style={[s.exName, warm ? { fontWeight: 600, fontSize: 11 } : {}]}
            />
            {/* Scientific Why note */}
            {showWhy !== false && r.why ? (
              <Text style={{ fontStyle: "italic", fontSize: 9, color: C.soft, marginTop: 3, lineHeight: 1.4 }}>
                Why: {r.why}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Video reference pills */}
        {r.links.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginLeft: warm ? 11 : isGrouped ? 31 : 27 }}>
            {r.links.map((l, i) => (
              <Link key={i} src={l.url} style={s.pill}>
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <Svg width={6} height={6} viewBox="0 0 10 10" style={{ marginRight: 3 }}>
                    <Polygon points="1,0 10,5 1,10" fill={C.link} />
                  </Svg>
                  <Text>{l.label || "Video"}</Text>
                </View>
              </Link>
            ))}
          </View>
        )}

        {/* Form cues / tips */}
        {r.cues.length > 0 && (
          <View style={{ marginLeft: warm ? 11 : isGrouped ? 31 : 27, marginTop: 5, fontSize: 10.5, lineHeight: 1.45 }}>
            <Bullets lines={r.cues.map((c, i) => ({ text: c.text, key: r.id + ":cue" + i }))} changed={changed} />
          </View>
        )}
      </View>

      {/* Sets Column */}
      <View
        style={[
          s.td,
          { width: "34%", borderLeftWidth: 0.6, borderLeftColor: C.rule, justifyContent: "center" },
        ]}
      >
        <Rich text={setsDisplay} forceRed={changed(r.id + ":sets", r.sets)} style={s.sets} />

        {/* Rest / Tempo / RIR pills */}
        {(r.restSec || r.tempo || (r.rir !== undefined && r.rir !== "") || r.technique) && !isCardio ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", marginTop: 3 }}>
            {r.restSec ? (
              <Text style={s.setMetaPill}>
                Rest {r.restSec >= 120 ? `${Math.round(r.restSec / 60)}m` : `${r.restSec}s`}
              </Text>
            ) : null}
            {r.tempo ? <Text style={s.setMetaPill}>{r.tempo}</Text> : null}
            {r.rir !== undefined && r.rir !== "" ? <Text style={s.setMetaPill}>RIR {r.rir}</Text> : null}
            {r.technique ? (
              <Text style={[s.setMetaPill, { color: C.orange, borderColor: C.orange }]}>{r.technique}</Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  )
}

/** Day table supporting superset groupings and brackets. */
function Day({
  day,
  idx,
  changed,
  showWhy,
  clientAge,
}: {
  day: WorkoutDay
  idx: number
  changed: (k: string, t: string) => boolean
  showWhy?: boolean
  clientAge?: number
}) {
  const m = day.title.match(/^(DAY\s*\d+)\s*[:\-–]\s*(.*)$/i)
  const no = m ? m[1].toUpperCase() : `DAY ${idx + 1}`
  const name = m ? m[2] : day.title
  if (day.rest)
    return (
      <View
        style={[s.card, { flexDirection: "row", alignItems: "center", padding: 10, backgroundColor: C.tint }]}
        wrap={false}
      >
        <Text style={s.dayNo}>{no}</Text>
        <Text style={[s.dayTitle, { fontSize: 14 }]}>{name}</Text>
      </View>
    )

  // Pre-calculate groups in day
  const groupLetters = new Map<string, string>()
  const groupCounts = new Map<string, number>()
  let currentLetterCode = 65 // 'A'

  day.rows.forEach((r) => {
    if (r.group) {
      if (!groupLetters.has(r.group)) {
        groupLetters.set(r.group, String.fromCharCode(currentLetterCode++))
      }
      groupCounts.set(r.group, (groupCounts.get(r.group) ?? 0) + 1)
    }
  })

  // Track numbering: non-grouped exercises get 1, 2, 3... Grouped get A1, A2...
  let generalExerciseIndex = 0
  const groupItemIndex = new Map<string, number>()

  // Aman 1 Nov: plans made before the seed fix have no header notes; print his standard ones
  const noNotes = !day.leftNote?.trim() && !day.rightNote?.trim()
  const leftNote = noNotes ? STANDARD_LEFT_NOTE : day.leftNote
  const rightNote = noNotes ? STANDARD_RIGHT_NOTE : day.rightNote

  const head = (
        <View style={{ flexDirection: "row" }}>
          <View style={[s.th, { width: "66%" }]}>
            <Text>EXERCISES</Text>
            {leftNote ? <Rich text={leftNote} style={[s.note, { color: "#FFB4A8" }]} /> : null}
          </View>
          <View style={[s.th, { width: "34%" }]}>
            <Text style={{ textAlign: "center" }}>SETS & REPS</Text>
            {rightNote ? (
              <Rich text={rightNote} style={[s.note, { color: "#FFB4A8", textAlign: "center" }]} />
            ) : null}
          </View>
        </View>
  )

  const rowEls = day.rows.map((r, ri) => {
          let label: number | string = 0
          let isGrouped = false

          if (r.type === "exercise") {
            if (r.group && groupLetters.has(r.group)) {
              isGrouped = true
              const letter = groupLetters.get(r.group)!
              const idxInGroup = (groupItemIndex.get(r.group) ?? 0) + 1
              groupItemIndex.set(r.group, idxInGroup)
              label = `${letter}${idxInGroup}`
            } else {
              label = ++generalExerciseIndex
            }
          }

          // Check if this is the last exercise in its group to print the group note
          const isLastInGroup =
            isGrouped &&
            r.group &&
            groupItemIndex.get(r.group) === groupCounts.get(r.group)

          const groupInfo = r.group && day.groups ? day.groups[r.group] : undefined
          const totalInGroup = r.group ? groupCounts.get(r.group) ?? 2 : 2
          const groupTypeName =
            totalInGroup === 2 ? "SUPERSET" : totalInGroup === 3 ? "TRI-SET" : "GIANT SET"
          const letter = r.group ? groupLetters.get(r.group) : ""

          // Each row is its own unbreakable block with side borders (no page-spanning card around rows):
          // inside a breakable card, a row at the page bottom got squashed instead of moving (Aman 31 Oct).
          const last = ri === day.rows.length - 1
          return (
            <View
              key={r.id}
              wrap={false}
              style={
                ri === 0
                  ? {}
                  : [
                      { borderLeftWidth: 0.8, borderRightWidth: 0.8, borderColor: C.rule },
                      last ? { borderBottomWidth: 0.8, borderBottomLeftRadius: 8, borderBottomRightRadius: 8, overflow: "hidden" } : {},
                    ]
              }
            >
              <ExerciseRow
                r={r}
                n={label}
                changed={changed}
                showWhy={showWhy}
                isGrouped={isGrouped}
                clientAge={clientAge}
              />

              {/* Tinted Group Note row directly following the group */}
              {isLastInGroup && (
                <View
                  style={[
                    s.tr,
                    {
                      backgroundColor: C.tint,
                      borderLeftWidth: 3,
                      borderLeftColor: C.orange,
                      paddingVertical: 5,
                      paddingHorizontal: 8,
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "center",
                    },
                  ]}
                  wrap={false}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: 700, fontSize: 8, color: C.orange, letterSpacing: 0.8 }}>
                      {groupTypeName} {letter} · REST {groupInfo?.restAfterSec ?? 90}s AFTER THE ROUND
                    </Text>
                    <Text style={{ fontSize: 8, color: C.soft, fontStyle: "italic", marginTop: 2 }}>
                      {groupInfo?.note || "Perform consecutively with minimal or zero rest between movements."}
                    </Text>
                  </View>
                </View>
              )}
            </View>
          )
        })

  // Day title + table header + first exercise never split (Aman 26 Oct: a day must not start at the
  // bottom of a page with its exercises on the next one). The rest of the rows may flow onto new pages.
  // The 12pt gap after a section is a margin on its LAST piece, never an empty spacer View: a spacer that
  // falls past a page end lands alone on a new page = blank page before a "Start on new page" section (7 Nov).
  const rest = rowEls.slice(1)
  // flat on purpose (no wrapper View): see ROOT RULE in RulesText
  return (
    <>
      <View wrap={false} style={rest.length ? undefined : { marginBottom: 12 }}>
        <View style={s.dayHead}>
          <Text style={s.dayNo}>{no}</Text>
          <Text style={s.dayTitle}>{name}</Text>
        </View>
        <View style={[s.card, rest.length ? { marginBottom: 0, borderBottomWidth: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 } : {}]}>
          {head}
          {rowEls[0]}
        </View>
      </View>
      {rest.slice(0, -1)}
      {rest.length > 0 && (
        <View wrap={false} style={{ marginBottom: 12 }}>
          {rest[rest.length - 1]}
        </View>
      )}
    </>
  )
}

function MealRow({ r, changed }: { r: DietRow; changed: (k: string, t: string) => boolean }) {
  if (r.type === "banner")
    return (
      <View style={s.tr} wrap={false}>
        <Rich text={r.label} forceRed={false} style={[s.banner, { flex: 1 }]} />
      </View>
    )
  return (
    <View style={s.tr} wrap={false}>
      <View style={[s.td, s.mealTd, { width: "21%" }]}>
        <Rich text={r.label} forceRed={changed(r.id + ":label", r.label)} style={{ fontWeight: 700, fontSize: 10 }} />
        {r.sub ? <Text style={{ color: C.mute, fontStyle: "italic", fontSize: 8.5 }}>{r.sub}</Text> : null}
        {r.option ? <Text style={{ color: C.red, fontWeight: 700, fontSize: 8.5, marginTop: 2 }}>{r.option}</Text> : null}
      </View>
      <View style={[s.td, s.mealTd, { width: "55%", borderLeftWidth: 0.6, borderLeftColor: C.rule }]}>
        <Bullets lines={r.items.map((c, i) => ({ text: c.text, key: r.id + ":item" + i }))} changed={changed} />
      </View>
      <View style={[s.td, s.mealTd, { width: "24%", borderLeftWidth: 0.6, borderLeftColor: C.rule }]}>
        {r.supplements.map((c, i) => (
          <Rich
            key={i}
            text={c.text}
            forceRed={changed(r.id + ":sup" + i, c.text)}
            style={{ textAlign: "center", fontSize: 8.5, marginTop: i ? 4 : 0 }}
          />
        ))}
      </View>
    </View>
  )
}

/** Aman 1 Nov: "fixed column for tentative water intake" — one box in the editor, printed at the end of every diet table */
function waterRow(water: string): DietRow {
  const w = water.trim()
  const amount = /^\d+([.,]\d+)?(\s*-\s*\d+([.,]\d+)?)?$/.test(w) ? `${w} Litres` : w
  return {
    id: "water",
    type: "meal",
    label: "WATER INTAKE",
    sub: "Per Day",
    option: "",
    items: [
      { text: `Roughly ${amount} Per Day, 250-500ml + or - to be adjusted depending upon your Thirst` },
      { text: "Monitor your urine colour regularly, shouldn't be Dark yellow except in the morning" },
    ],
    supplements: [],
  }
}

function Diet({ plan, changed, water }: { plan: DietPlan; changed: (k: string, t: string) => boolean; water?: string }) {
  // Macros print only when Aman ticked "Show to client"
  const macros = plan.macros?.show ? MACRO_FIELDS.filter((f) => plan.macros?.[f.k]?.trim()) : []
  // fixed water box replaces any hand-typed "Water Intake" row (old plans) so it never prints twice
  const rows = water?.trim()
    ? [...plan.rows.filter((r) => !/water\s*intake/i.test(r.label)), waterRow(water)]
    : plan.rows
  // Aman 5 Nov: "VEG DIET PLAN" + table header sat at a page bottom with the meals on the next page.
  // Same as workout days: title + header + first meal never split, other rows flow (each unbreakable).
  const rest = rows.slice(1)
  // flat on purpose (no wrapper View): see ROOT RULE in RulesText
  return (
    <>
      <View wrap={false} style={rest.length ? undefined : { marginBottom: 12 }}>
        <Text style={[s.h2, { fontSize: 19 }]}>{plan.title}</Text>
        {macros.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", backgroundColor: C.tint, borderRadius: 6, paddingVertical: 6, paddingHorizontal: 8, marginBottom: 8 }}>
            {macros.map((f) => (
              <Text key={f.k} style={{ fontSize: 9.5, color: C.ink, marginRight: 14 }}>
                <Text style={{ color: C.mute, fontWeight: 600 }}>{f.label} </Text>
                <Text style={{ fontWeight: 700 }}>{plan.macros![f.k]!.trim()} {f.unit}</Text>
              </Text>
            ))}
          </View>
        )}
        <View style={[s.card, rest.length ? { marginBottom: 0, borderBottomWidth: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 } : {}]}>
          <View style={{ flexDirection: "row" }}>
            <Text style={[s.th, { width: "21%" }]}>MEALS</Text>
            <Text style={[s.th, { width: "55%" }]}>DIET</Text>
            <Text style={[s.th, { width: "24%", textAlign: "center" }]}>SUPPLEMENTS</Text>
          </View>
          {rows[0] ? <MealRow r={rows[0]} changed={changed} /> : null}
        </View>
      </View>
      {rest.map((r, i) => (
        <View
          key={r.id}
          wrap={false}
          style={[
            { borderLeftWidth: 0.8, borderRightWidth: 0.8, borderColor: C.rule },
            i === rest.length - 1 ? { borderBottomWidth: 0.8, borderBottomLeftRadius: 8, borderBottomRightRadius: 8, overflow: "hidden", marginBottom: 12 } : {},
          ]}
        >
          <MealRow r={r} changed={changed} />
        </View>
      ))}
    </>
  )
}

function Closing({ text }: { text: string }) {
  if (!text.trim()) return null
  return (
    <View style={{ marginTop: 14 }} wrap={false}>
      {text.split("\n").map((l, i, a) => (
        <Text
          key={i}
          style={
            i === a.length - 1
              ? { fontFamily: "Fraunces", fontStyle: "italic", fontWeight: 600, fontSize: 16, color: C.orange }
              : { color: C.soft }
          }
        >
          {l}
        </Text>
      ))}
    </View>
  )
}

/** Technique Reference box printed once before Day 1 if special techniques are used. */
function TechniqueGuide({ doc }: { doc: PlanDoc }) {
  const d = doc.data
  if (!d.workout) return null

  // Check which techniques are actually used across all days
  const usedTechniques: { title: string; note: string }[] = []
  let hasSupersets = false
  let hasTriSets = false
  let hasGiantSets = false
  let hasDropSet = false
  let hasDoubleDrop = false
  let hasRir = false
  let hasTempo = false
  let hasPartials = false

  d.workout.days.forEach((day) => {
    const groupCounts = new Map<string, number>()
    day.rows.forEach((r) => {
      if (r.group) groupCounts.set(r.group, (groupCounts.get(r.group) ?? 0) + 1)
      if (r.technique?.toLowerCase().includes("double")) hasDoubleDrop = true
      else if (r.technique?.toLowerCase().includes("drop")) hasDropSet = true
      else if (r.technique?.toLowerCase().includes("partial")) hasPartials = true
      if (r.rir !== undefined && r.rir !== "") hasRir = true
      if (r.tempo) hasTempo = true
    })
    groupCounts.forEach((c) => {
      if (c === 2) hasSupersets = true
      else if (c === 3) hasTriSets = true
      else if (c >= 4) hasGiantSets = true
    })
  })

  const techDefs = (exerciseDb.techniques ?? {}) as Record<string, string>

  if (hasSupersets && techDefs.superset) {
    usedTechniques.push({ title: "SUPERSET", note: techDefs.superset })
  }
  if (hasTriSets && techDefs.tri_set) {
    usedTechniques.push({ title: "TRI-SET", note: techDefs.tri_set })
  }
  if (hasGiantSets && techDefs.giant_set) {
    usedTechniques.push({ title: "GIANT SET", note: techDefs.giant_set })
  }
  if (hasDropSet && techDefs.drop_set) {
    usedTechniques.push({ title: "DROP SET", note: techDefs.drop_set })
  }
  if (hasDoubleDrop && techDefs.double_drop) {
    usedTechniques.push({ title: "DOUBLE DROP SET", note: techDefs.double_drop })
  }
  if (hasRir && techDefs.rir) {
    usedTechniques.push({ title: "RIR (REPS IN RESERVE)", note: techDefs.rir })
  }
  if (hasTempo && techDefs.tempo) {
    usedTechniques.push({ title: "TEMPO (REP SPEED)", note: techDefs.tempo })
  }
  if (hasPartials && techDefs.partials) {
    usedTechniques.push({ title: "PARTIAL REPS", note: techDefs.partials })
  }

  if (!usedTechniques.length) return null

  return (
    <View style={[s.card, { backgroundColor: C.tint, borderColor: C.orange, padding: 10, marginBottom: 14 }]} wrap={false}>
      <Text style={{ fontFamily: "Fraunces", fontStyle: "italic", fontWeight: 600, fontSize: 13, color: C.orange, marginBottom: 4 }}>
        How to Use This Plan & Technique Notes
      </Text>
      {usedTechniques.map((item, idx) => (
        <View key={idx} style={{ marginTop: idx ? 3 : 0, flexDirection: "row" }}>
          <Text style={{ fontWeight: 700, fontSize: 8, color: C.orange, width: "24%" }}>{item.title}:</Text>
          <Text style={{ fontSize: 8, color: C.soft, flex: 1 }}>{item.note}</Text>
        </View>
      ))}
    </View>
  )
}

/** assetBase = site origin in the browser, or the public/ folder path when rendering in Node. */
export function PlanPdf({ doc, assetBase }: { doc: PlanDoc; assetBase: string }) {
  registerFonts(assetBase)
  const logo = assetBase + "/images/aman/logo.jpg"
  const d = doc.data
  const changed = makeChanged(d)
  const np = d.newPage ?? {} // Aman 7 Nov: per-section "Start on new page" switches

  // Compute age from DOB row in header if present
  const dobRow = d.header.rows.find((r) => r.label.toLowerCase().includes("birth") || r.label.toLowerCase().includes("dob"))
  const clientAge = calcAge(dobRow?.value)

  // Aman 7 Nov: "Start on new page" = a real new <Page>, never react-pdf's break prop (that one always breaks,
  // even at the top of a page, so two breaks in a row or a section landing at a page top left a blank page).
  const on = (flag?: boolean): Item[] => (flag ? [PAGE] : [])
  const closing = d.workout?.closing ?? d.diet?.closing ?? ""
  const intro: Item[] = [
    <Cover key="cover" doc={doc} logo={logo} />,
    // Aman 26 Oct: highlight these points and make the text bigger
    ...(d.showRules && d.workout?.rules
      ? rulesItems({ k: "ip", md: d.workout.rules, big: true, box: true, newPage: np.rules, heading: <Text style={[s.h2, { fontSize: 20 }]}>Important Points</Text> })
      : []),
    ...(d.showRules && d.diet?.rules ? rulesItems({ k: "dr", md: d.diet.rules, newPage: np.rules }) : []),
  ]
  const body: Item[] = [
    // Technique Guide Box before Day 1
    d.workout ? <TechniqueGuide key="tech" doc={doc} /> : null,
    ...(d.workout?.days.map((day, i) => (
      <Day key={day.id} day={day} idx={i} changed={changed} showWhy={d.showWhy !== false} clientAge={clientAge} />
    )) ?? []),
    ...(d.diet?.plans.flatMap((p) => [...on(np["diet:" + p.id]), <Diet key={p.id} plan={p} changed={changed} water={d.diet?.water} />]) ?? []),
    // flat on purpose: band + first card move to the next page together (Aman 7 Nov squash)
    ...(d.diet?.cardio?.trim() ? [<View key="cs" style={{ height: 6 }} />, ...rulesItems({ k: "ca", md: d.diet.cardio, variant: "cardio", newPage: np.cardio, isChanged: (t) => changed("diet:cardio:" + t, t) })] : []),
    d.workout?.note ? (
      <Text key="note" style={{ color: C.red, fontWeight: 700, textAlign: "center", marginTop: 12 }}>
        {d.workout.note}
      </Text>
    ) : null,
    ...(closing.trim() ? [...on(np.closing), <Closing key="closing" text={closing} />] : []),
  ]

  // workout: cover + Important Points on page 1, plan from page 2. Diet: flows straight on after the rules
  // (3 Nov: a forced new page left half-empty pages); Aman adds pages with the switches / --- / Enter x3.
  const items = d.workout ? [...intro, PAGE, ...body] : [...intro, ...body]
  return (
    <Document title={doc.title} author="Aman Khurana Fitness">
      {toPages(items).map((chunk, i) => (
        <Page key={i} size="A4" style={s.page}>
          {chunk}
          <Footer />
        </Page>
      ))}
    </Document>
  )
}

/** Splits the item list at PAGE markers. Empty pages are dropped, so 2 markers in a row = 1 new page. */
function toPages(items: Item[]): ReactNode[][] {
  const pages: ReactNode[][] = [[]]
  for (const it of items) {
    if (it === PAGE) {
      const cur = pages[pages.length - 1]
      while (cur.length && isSpacer(cur[cur.length - 1])) cur.pop() // a spacer at a page end could spill onto a blank page
      if (cur.length) pages.push([])
    } else if (it) pages[pages.length - 1].push(it as ReactNode)
  }
  if (pages.length > 1 && !pages[pages.length - 1].some((n) => !isSpacer(n))) pages.pop()
  return pages
}
const isSpacer = (n: ReactNode) => isValidElement(n) && n.key === "cs"

/** Builds the PDF on the phone itself. Slow there (~8s on a mid phone); used only as a fallback. */
export async function renderPlanPdfLocally(doc: PlanDoc): Promise<Blob> {
  return pdf(<PlanPdf doc={doc} assetBase={window.location.origin} />).toBlob()
}
