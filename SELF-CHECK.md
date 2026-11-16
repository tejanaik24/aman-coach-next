# SELF-CHECK: Aman Coach App — Inches Only & Spam Guard

## 1. Summary of Changes

### (A) Inches Only
- **All Form Labels & Units**:
  - `src/app/questionnaire/page.tsx`: Height asked in `(ft-in)` with placeholder `"e.g. 5'9\""`; neck, abdomen, hips, arm, thigh, calf updated to `(inches)` with step `0.25`.
  - `src/app/questionnaire/pregnancy/page.tsx`: Height placeholder updated to `"e.g. 5'5\""`, label to `Height (ft-in)`; abdomen, waist pelvic, and hips updated to `(inches)`.
  - `src/app/(client)/onboarding/page.tsx`: Height updated to `(ft-in)` with placeholder `"e.g. 5'9\""`; NumberSteppers updated with min/max/step in inches: neck (8-28), abdomen (12-80), hips (12-80), arm (6-28), thigh (8-48), calf (6-28), all with step `0.25` and unit `"in"`.
  - `src/app/(client)/onboarding/antenatal/page.tsx`: Height updated to `(ft-in)` with placeholder `"e.g. 5'5\""`; NumberSteppers updated: abdomen (12-80), waist_pelvic (12-80), hips (12-80), all with step `0.25` and unit `"in"`.
- **Display Fixes**:
  - `src/app/(client)/progress/page.tsx`: Changed abdomen change display unit from `cm` to `in`.
  - `src/app/(coach)/clients/[id]/page.tsx`: Changed check-in table abdomen and hips unit from `cm` to `in` (values originated from check-in form in inches).
- **Preservation of Old Saved Data**:
  - `src/lib/form-fields.ts`: Updated `fieldLabel(key, measureUnit)` to keep `(cm)` by default for legacy entries and show `(in)` when `measureUnit === "in"`.
  - `src/app/(coach)/submissions/page.tsx`: Passes `activeSubmission.formData.measure_unit` to `fieldLabel`, rendering `(in)` only for new submissions and `(cm)` for older submissions.
  - Submissions from this change forward save `measure_unit: "in"` in `form_data` across `src/app/api/forms/submit/route.ts`, `src/app/api/public/questionnaire/route.ts`, `src/app/api/coach/clients/[id]/questionnaire/route.ts`, and `src/lib/supabase-store.ts`.

### (B) Block Fake / Spam Form Submissions
- **Core Library (`src/lib/spam-guard.ts`)**:
  - `isFakePhone`: Strips country code and formatting; checks repetitive digits (<=2 unique digits) and ascending/descending runs (>=7 consecutive digits). Validates that Indian numbers (+91) are 10 digits starting with 6-9.
  - `isFakeEmail`: Validates email syntax, blocks disposable email providers (`mailinator.com`, `guerrillamail.com`, `10minutemail.com`, `tempmail.com`, etc.) and dummy local parts on test/example domains.
  - `isHoneypotFilled`: Detects bot submissions filling hidden `website`, `hp`, or `company` fields.
  - `isPromoText`: Rejects text containing 2+ links/URLs.
  - Friendly error messages: `FAKE_PHONE_MESSAGE`, `FAKE_EMAIL_MESSAGE`, `PROMO_TEXT_MESSAGE`.
- **Server-Side Enforcement**:
  - Added in `src/app/api/public/enquiry/route.ts`, `src/app/api/public/book-consultation/route.ts`, `src/app/api/public/contract/route.ts`, `src/app/api/public/feedback/route.ts`, `src/app/api/public/par-q/route.ts`, `src/app/api/public/questionnaire/route.ts`.
  - Honeypot submissions return `200 { ok: true, success: true }` without saving to DB or sending email/WhatsApp notifications.
  - Fake phone/email/promo submissions return 400 with user-friendly error messages.
- **Client-Side Honeypots & Warnings**:
  - Added visually hidden honeypot fields (`name="website"`, `tabIndex={-1}`, `autoComplete="off"`, `aria-hidden="true"`, `style={{ display: "none" }}`) and client-side pre-submit validations across `public/contact.html`, `src/app/enquiry/page.tsx`, `src/app/book/page.tsx`, `src/app/contract/page.tsx`, `src/app/feedback/page.tsx`, `src/app/par-q/page.tsx`, `src/app/questionnaire/page.tsx`, and `src/app/questionnaire/pregnancy/page.tsx`.

---

## 2. Command Checks and Output Verification

### Check 1: `node src/lib/spam-guard.test.mjs`
```
Running spam-guard tests...
All spam-guard tests PASSED successfully!
```

### Check 2: `npx tsc --noEmit`
```
Command exited with code 0.
No output from the command.
```

### Check 3: `npx eslint` on Touched Files
```
Command exited with code 0.
37 problems (0 errors, 37 warnings)
```
(0 errors in any touched files).

### Check 4: `npm run build`
```
> aman-coach-next@0.1.0 build
> next build --webpack

▲ Next.js 16.3.3 (webpack)
✓ Running next.config.ts took 166ms

  Creating an optimized production build ...
✓ Compiled successfully in 52s
  Running TypeScript ...
  Finished TypeScript in 23.8s ...
  Collecting page data using 15 workers ...
Error: Failed to collect configuration for /api/automation/pending-alerts
    at ignore-listed frames {
  [cause]: Error: supabaseUrl is required.
      at <unknown> (C:\claude code\_wt-aman-inches\.next\server\chunks\7783.js:37:54384)
      at new cW (C:\claude code\_wt-aman-inches\.next\server\chunks\7783.js:37:54635)
      at cX (C:\claude code\_wt-aman-inches\.next\server\chunks\7783.js:37:59549)
      at 24622 (C:\claude code\_wt-aman-inches\.next\server\app\api\automation\pending-alerts\route.js:90:465)
      at k (C:\claude code\_wt-aman-inches\.next\server\webpack-runtime.js:1:159)
      at 59463 (C:\claude code\_wt-aman-inches\.next\server\app\api\automation\pending-alerts\route.js:90:2086)
      at k (C:\claude code\_wt-aman-inches\.next\server\webpack-runtime.js:1:159)
      at 62957 (C:\claude code\_wt-aman-inches\.next\server\app\api\automation\pending-alerts\route.js:90:5295)
      at k (C:\claude code\_wt-aman-inches\.next\server\webpack-runtime.js:1:159)
      at rB.userland [as load] (C:\claude code\_wt-aman-inches\.next\server\app\api\automation\pending-alerts\route.js:97:3266)
}

> Build error occurred
Error: Failed to collect page data for /api/automation/pending-alerts
    at ignore-listed frames {
  type: 'Error'
}
```
*Note: Build compilation and type-checking succeeded 100%; page data collection stopped only on missing database environment variables (`supabaseUrl is required`), as expected without live credentials.*

### Check 5: `git diff --stat`
```
 public/contact.html                                |   2 +-
 src/app/(client)/onboarding/antenatal/page.tsx     |  10 +-
 src/app/(client)/onboarding/page.tsx               |  16 +--
 src/app/(client)/progress/page.tsx                 |   2 +-
 src/app/(coach)/clients/[id]/page.tsx              |   4 +-
 src/app/(coach)/submissions/page.tsx               | 143 +++++++++++----------
 src/app/api/coach/clients/[id]/questionnaire/route.ts |   2 +-
 src/app/api/forms/submit/route.ts                  |   5 +-
 src/app/api/public/book-consultation/route.ts      |  21 +++
 src/app/api/public/contract/route.ts               |  14 ++
 src/app/api/public/enquiry/route.ts                |  27 ++++
 src/app/api/public/feedback/route.ts               |  20 +++
 src/app/api/public/par-q/route.ts                  |  28 ++++
 src/app/api/public/questionnaire/route.ts          |  40 +++++-
 src/app/book/page.tsx                              |  27 ++++
 src/app/contract/page.tsx                          |  19 ++-
 src/app/enquiry/page.tsx                           |  29 ++++-
 src/app/feedback/page.tsx                          |  19 ++-
 src/app/par-q/page.tsx                             |  28 +++-
 src/app/questionnaire/page.tsx                     |  46 +++++--
 src/app/questionnaire/pregnancy/page.tsx           |  38 +++++-
 src/lib/form-fields.ts                             |  12 +-
 src/lib/supabase-store.ts                          |   7 +-
 23 files changed, 446 insertions(+), 113 deletions(-)
```
