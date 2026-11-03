// Run: npx tsx scripts/check-text-links.mts  (Aman 2 Nov: several links inside one red line)
import assert from "node:assert"
import { addTextLink, bareUrl, removeTextLink, textLinks, tokenize } from "../src/lib/plan/types"

// his real line: link pasted raw in brackets -> words linked, raw url gone
const real = "30-40 minutes Before BED TIME: 1 Tab Magnesium (https://amzn.in/d/07LoNAtN)"
assert.equal(bareUrl(real), "https://amzn.in/d/07LoNAtN")
const a = addTextLink(real, "1 Tab Magnesium", bareUrl(real))
assert.equal(a, "30-40 minutes Before BED TIME: [1 Tab Magnesium](https://amzn.in/d/07LoNAtN)")
assert.equal(bareUrl(a), "")
// Shrishti's real saved line has a double space; must link it, never print the words twice
const shr = "30-40 minutes Before BED TIME: 1  Tab Magnesium (https://amzn.in/d/07LoNAtN)"
assert.equal(addTextLink(shr, "1 tab magnesium", bareUrl(shr)), "30-40 minutes Before BED TIME: [1  Tab Magnesium](https://amzn.in/d/07LoNAtN)")

// two links in one red line, red stars kept, both clickable and red
const b = addTextLink(addTextLink("*1 Magnesium + 1 Zinc at night*", "Magnesium", "amzn.in/m"), "Zinc", "amzn.in/z")
assert.equal(b, "*1 [Magnesium](https://amzn.in/m) + 1 [Zinc](https://amzn.in/z) at night*")
assert.deepEqual(textLinks(b).map((l) => l.label), ["Magnesium", "Zinc"])
const toks = tokenize(b)
assert.ok(toks.every((t) => t.red), "whole line must stay red")
assert.deepEqual(toks.filter((t) => t.url).map((t) => t.url), ["https://amzn.in/m", "https://amzn.in/z"])

// words not in the line: added at the end, inside the red stars
assert.equal(addTextLink("*Before bed*", "Buy here", "x.in"), "*Before bed [Buy here](https://x.in)*")
// same words already linked: next plain copy gets linked, existing link untouched
assert.equal(addTextLink("[Whey](https://a.in) or Whey", "Whey", "b.in"), "[Whey](https://a.in) or [Whey](https://b.in)")
// remove keeps the words
assert.equal(removeTextLink(b, 0), "*1 Magnesium + 1 [Zinc](https://amzn.in/z) at night*")
// empty input changes nothing
assert.equal(addTextLink("abc", " ", "x.in"), "abc")
console.log("text links: all checks pass")
