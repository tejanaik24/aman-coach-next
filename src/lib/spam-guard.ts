/**
 * Spam & Fake Lead Protection
 *
 * Blocks:
 * 1. Fake phone numbers (repetition <=2 unique digits, ascending/descending sequence >=7,
 *    and Indian numbers not 10 digits starting with 6-9).
 * 2. Disposable / fake emails (mailinator, guerrillamail, tempmail, etc., or test/asdf on example/test domains).
 * 3. Honeypot submissions (bots filling hidden website / hp fields).
 * 4. Promotional spam (messages containing 2+ links / URLs).
 */

export const FAKE_PHONE_MESSAGE = "Please enter your real mobile number"
export const FAKE_EMAIL_MESSAGE = "Please enter a real email"
export const PROMO_TEXT_MESSAGE = "Please remove links from your message and try again"

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "10minutemail.com",
  "tempmail.com",
  "temp-mail.org",
  "yopmail.com",
  "trashmail.com",
  "sharklasers.com",
  "getnada.com",
  "dispostable.com",
])

const FAKE_LOCAL_PARTS = new Set(["test", "asdf", "abc", "xyz", "fake"])

/**
 * Checks if a phone number is fake, malformed, or a dummy sequence.
 * Strips formatting/country code and validates the core number.
 */
export function isFakePhone(phone: string, countryCode?: string): boolean {
  if (!phone || typeof phone !== "string") return true
  const trimmed = phone.trim()
  if (!trimmed) return true

  const digitsOnly = trimmed.replace(/\D/g, "")
  if (!digitsOnly) return true

  const rawDial = (countryCode || "").trim().replace(/^\+/, "")

  // Determine if this should be treated as an Indian number:
  // - explicitly +91 / 91
  // - starts with +91 in phone string
  // - no country code provided, but has 10 digits or 12 digits starting with 91 or 11 digits starting with 0
  const isIndian =
    rawDial === "91" ||
    trimmed.startsWith("+91") ||
    (!rawDial &&
      !trimmed.startsWith("+") &&
      (digitsOnly.length === 10 ||
        (digitsOnly.length === 12 && digitsOnly.startsWith("91")) ||
        (digitsOnly.length === 11 && digitsOnly.startsWith("0"))))

  let coreDigits = digitsOnly

  if (isIndian) {
    if (coreDigits.startsWith("91") && coreDigits.length === 12) {
      coreDigits = coreDigits.slice(2)
    } else if (coreDigits.startsWith("0") && coreDigits.length === 11) {
      coreDigits = coreDigits.slice(1)
    } else if (coreDigits.length > 10) {
      coreDigits = coreDigits.slice(-10)
    }

    // Indian mobiles must be exactly 10 digits starting with 6, 7, 8, or 9
    if (coreDigits.length !== 10) return true
    if (!/^[6-9]/.test(coreDigits)) return true
  } else {
    // Non-Indian numbers: strip dialing code if present at the start of digits
    if (rawDial && coreDigits.startsWith(rawDial)) {
      coreDigits = coreDigits.slice(rawDial.length)
    }
    if (coreDigits.length < 6 || coreDigits.length > 12) return true
  }

  // 1. Repetitive digits: <= 2 unique digits (e.g. 9999999999, 9898989898)
  if (new Set(coreDigits).size <= 2) return true

  // 2. Sequential ascending or descending run of 7+ digits (e.g. 9876543210, 1234567890)
  let up = 1
  let down = 1
  for (let i = 1; i < coreDigits.length; i++) {
    const d = (Number(coreDigits[i]) - Number(coreDigits[i - 1]) + 10) % 10
    up = d === 1 ? up + 1 : 1
    down = d === 9 ? down + 1 : 1
    if (up >= 7 || down >= 7) return true
  }

  return false
}

/**
 * Checks if an email is disposable, dummy, or invalid.
 * If empty/falsy, returns false (so optional email fields don't fail unless filled).
 */
export function isFakeEmail(email?: string | null): boolean {
  if (!email || typeof email !== "string") return false
  const trimmed = email.trim().toLowerCase()
  if (!trimmed) return false

  // Basic syntax check
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailRegex.test(trimmed)) return true

  const parts = trimmed.split("@")
  if (parts.length !== 2) return true
  const [localPart, domain] = parts

  // Check known disposable domains & subdomains
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true
  for (const disposable of DISPOSABLE_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${disposable}`)) return true
  }

  // Check dummy domains
  const dummyDomainPatterns = [
    /^example\.(com|org|net)$/,
    /^test\.(com|org|net)$/,
    /^sample\.(com|org|net)$/,
    /^localhost$/,
    /^invalid$/,
  ]
  if (dummyDomainPatterns.some((pattern) => pattern.test(domain))) return true

  // Dummy local parts on test/example domains
  if (FAKE_LOCAL_PARTS.has(localPart) && (domain.includes("test") || domain.includes("example"))) {
    return true
  }

  return false
}

/**
 * Checks if a hidden honeypot field was filled by a bot.
 * Accepts either a plain object or a FormData object.
 */
export function isHoneypotFilled(data: Record<string, unknown> | FormData | null | undefined): boolean {
  if (!data) return false

  if (typeof FormData !== "undefined" && data instanceof FormData) {
    const w = data.get("website")
    const hp = data.get("hp")
    const c = data.get("company")
    return Boolean(
      (typeof w === "string" && w.trim()) ||
      (typeof hp === "string" && hp.trim()) ||
      (typeof c === "string" && c.trim())
    )
  }

  const obj = data as Record<string, unknown>
  const w = obj.website
  const hp = obj.hp
  const c = obj.company
  return Boolean(
    (typeof w === "string" && w.trim()) ||
    (typeof hp === "string" && hp.trim()) ||
    (typeof c === "string" && c.trim())
  )
}

/**
 * Checks if a text message contains 2 or more links (promotional spam).
 * Real clients don't paste multiple URLs in inquiry / consultation / feedback forms.
 */
export function isPromoText(text?: string | null): boolean {
  if (!text || typeof text !== "string") return false
  const matches = text.match(/https?:\/\/|www\./gi)
  return Boolean(matches && matches.length >= 2)
}
