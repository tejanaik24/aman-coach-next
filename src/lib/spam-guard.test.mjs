import assert from "node:assert/strict"
import {
  isFakePhone,
  isFakeEmail,
  isHoneypotFilled,
  isPromoText,
} from "./spam-guard.ts"

console.log("Running spam-guard tests...")

// 1. Phone tests
// Fake numbers
assert.equal(isFakePhone("9999999999"), true, "9999999999 must be fake")
assert.equal(isFakePhone("9876543210"), true, "9876543210 must be fake")
assert.equal(isFakePhone("1234567890"), true, "1234567890 must be fake")
assert.equal(isFakePhone("9898989898"), true, "9898989898 must be fake")
assert.equal(isFakePhone("6789012345"), true, "6789012345 must be fake")
assert.equal(isFakePhone("12345"), true, "Short phone must be fake")
assert.equal(isFakePhone("5123456789"), true, "Indian phone not starting with 6-9 must be fake")

// Real numbers
assert.equal(isFakePhone("9815690656"), false, "9815690656 must be real")
assert.equal(isFakePhone("+91 98156 90656"), false, "+91 98156 90656 must be real")
assert.equal(isFakePhone("9815690656", "+91"), false, "9815690656 with +91 must be real")
assert.equal(isFakePhone("9814123891"), false, "9814123891 must be real")

// 2. Email tests
assert.equal(isFakeEmail("spammer@mailinator.com"), true, "mailinator.com must be blocked")
assert.equal(isFakeEmail("bot@guerrillamail.com"), true, "guerrillamail.com must be blocked")
assert.equal(isFakeEmail("temp@10minutemail.com"), true, "10minutemail.com must be blocked")
assert.equal(isFakeEmail("disposable@tempmail.com"), true, "tempmail.com must be blocked")
assert.equal(isFakeEmail("test@example.com"), true, "test@example.com must be blocked")
assert.equal(isFakeEmail("fake@test.com"), true, "fake@test.com must be blocked")
assert.equal(isFakeEmail("not-an-email"), true, "invalid email must be blocked")

assert.equal(isFakeEmail("client@gmail.com"), false, "client@gmail.com must pass")
assert.equal(isFakeEmail("aman@amankhuranafitness.com"), false, "custom domain must pass")
assert.equal(isFakeEmail(""), false, "empty email must pass (optional)")
assert.equal(isFakeEmail(null), false, "null email must pass (optional)")

// 3. Honeypot tests
assert.equal(isHoneypotFilled({ website: "http://spam.com" }), true, "Filled website honeypot must be caught")
assert.equal(isHoneypotFilled({ company: "Real Co" }), false, "A real company field must never be treated as a trap")
assert.equal(isHoneypotFilled({ name: "Aman", website: "" }), false, "Empty honeypot must pass")
assert.equal(isHoneypotFilled({ name: "Aman" }), false, "Missing honeypot must pass")

// 4. Promo text tests
assert.equal(isPromoText("Check out https://spam1.com and https://spam2.com for deals!"), true, "2 URLs must be flagged as promo")
assert.equal(isPromoText("Visit www.deal.com or www.other.com"), true, "2 www links must be flagged as promo")
assert.equal(isPromoText("Hello coach, I want fat loss guidance."), false, "Normal text must pass")
assert.equal(isPromoText("Here is my previous trainer: https://trainer.com"), false, "Single URL passes")

console.log("All spam-guard tests PASSED successfully!")
