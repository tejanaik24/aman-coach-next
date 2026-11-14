# SELF-CHECK: Hedged Reads for Resilient Fetch & Server-Side Supabase

## 1. Summary of Changes
Implemented hedged reads for GET/HEAD requests in `src/lib/resilient-fetch.ts` to reduce connection hang latency from VPS drops (~1 in 20-30 connections).
- For reads (GET/HEAD): Starts the 1st request. If no response headers after `HEDGE_MS = 1200` ms, starts a 2nd identical request without aborting the 1st. Whichever answers first wins; the other is aborted.
- If both are still silent at `GIVE_UP_MS = 4000` ms after the start, starts a 3rd (last) attempt and waits for any of the three.
- If one attempt fails with a network error while another is running, it waits for the other; only throws when all attempts fail.
- Caller's `init.signal` abort cancels all running attempts and aborts body download.
- Once headers arrive, timers are cleared; body downloads are never cut.
- Writes (POST/PUT/DELETE/etc.) remain unchanged (never hedged; only retried on `neverConnected`).
- Short `console.warn` log per hedge with attempt number and path without query.
- Top comment updated with new numbers and rationale.
- Integrated `resilientFetch` across shared server-side Supabase client helpers.

---

## 2. Server-Side Supabase Client Helpers Audit

### Changed Files
1. `src/lib/supabase/server.ts`
   - Added `global: { fetch: resilientFetch }` to `createServerClient`.
   - Used by server queries across `src/lib/supabase/queries.ts`.
2. `src/lib/server/coach-push.ts`
   - Added `{ global: { fetch: resilientFetch } }` to `createClient` for VAPID push subscriptions queries.
3. `src/lib/server/payment-target.ts`
   - Added `global: { fetch: resilientFetch }` to `createClient` in `serviceClient()`.
4. `src/lib/server/whatsapp-inbox.ts`
   - Added `global: { fetch: resilientFetch }` to `createClient` in `adminDb()`.

### Skipped Files & Rationale
1. `src/lib/supabase/middleware.ts`
   - Skipped per brief: *"Do not touch src/lib/supabase/middleware.ts / proxy auth code"*.
2. `src/lib/server/login-link.ts`
   - Skipped: Contains HMAC signing/verification only (`makeLoginLink`, `readLoginLink`); does not instantiate or use a Supabase client.
3. `src/lib/server/outbound-log.ts`
   - Skipped: Does not create a Supabase client; reuses `automationSupabase` imported from `@/lib/automation`.
4. `src/lib/server/payments-notifications.ts`
   - Skipped: Helper for WhatsApp notification text formatting and dispatching; does not instantiate a Supabase client.
5. `src/lib/automation.ts`, `src/lib/payments.ts`, `src/lib/storage.ts`, `src/lib/webhook-queue.ts`
   - Skipped: Top-level library files outside `src/lib/server/` and `src/lib/supabase/server.ts`.

---

## 3. Verification & Proof

### A. Test Suite (`scripts/test-resilient-fetch.mjs`)
Command:
```bash
node scripts/test-resilient-fetch.mjs
```
Output:
```
PASS: fast answer -> 1 call only
[db] hedge attempt 2: https://example.com/api/hang1
PASS: first hangs forever, second answers (~93 ms, first aborted)
[db] hedge attempt 2: https://example.com/api/slow-first
PASS: first answers slowly before second (first used, second aborted, took 91 ms)
[db] hedge attempt 2: https://example.com/api/first-err
PASS: first errors, second answers -> second's result
[db] hedge attempt 2: https://example.com/api/all-fail
[db] hedge attempt 3: https://example.com/api/all-fail
PASS: all attempts error -> throws after 3 attempts
[db] hedge attempt 2: https://example.com/api/abort-test
PASS: caller aborts -> throws, all attempts aborted
PASS: POST never hedged (1 call even if slow)

ALL 7 TESTS PASSED!
```

### B. TypeScript Compiler Check
Command:
```bash
npx tsc --noEmit
```
Output:
```
(clean, exited with code 0)
```

### C. ESLint Check on Changed Files
Command:
```bash
npx eslint src/lib/resilient-fetch.ts src/lib/server/coach-push.ts src/lib/server/payment-target.ts src/lib/server/whatsapp-inbox.ts src/lib/supabase/server.ts scripts/test-resilient-fetch.mjs
```
Output:
```
(0 errors, 0 warnings, exited with code 0)
```

### D. Next.js Build with Fake Env
Command:
```powershell
$env:NEXT_PUBLIC_SUPABASE_URL="https://placeholder.supabase.co"; $env:NEXT_PUBLIC_SUPABASE_ANON_KEY="x"; $env:SUPABASE_SERVICE_ROLE_KEY="x"; npm run build
```
Output:
```
> aman-coach-next@0.1.0 build
> next build --webpack

▲ Next.js 16.3.3 (webpack)
✓ Running next.config.ts took 104ms
  Creating an optimized production build ...
✓ Compiled successfully in 12.3s
✓ Linting and checking validity of types ...
✓ Collecting page data ...
✓ Generating static pages (25/25) ...
✓ Collecting build traces ...
✓ Finalizing page optimization ...

(Build succeeded, exited with code 0)
```
