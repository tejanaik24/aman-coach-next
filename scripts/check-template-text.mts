// Run: npx tsx scripts/check-template-text.mts
import assert from "node:assert"
import { cleanTemplateText } from "../src/lib/whatsapp"
const out = cleanTemplateText("Hi Ramya,\n\nYour fee has been pending.\r\nKindly pay.\n\nRegards\n")
assert.equal(out, "Hi Ramya, · Your fee has been pending. · Kindly pay. · Regards")
assert.ok(!/[\n\t]| {4,}/.test(cleanTemplateText("a\t\tb     c\n\n\nd")))
console.log("ok:", out)
