# BRIEF: Aman coach app - shorter freezes when the server drops a connection (job type: app code, small)

Folder: `C:\claude code\aman-14nov-gemini4` (git worktree, branch `aman-14nov-d`). Work ONLY here.
No .env.local on purpose. Never add one. Read `D:\Vyzma\_BRAIN\gemini-agent\LESSONS.md` first (rule 38).
Write `SELF-CHECK.md` with proof. Do NOT deploy, push, git reset/checkout/restore, or message anyone. Commit on this branch when done.

## Problem
The database server (VPS, coach-api.nifsindia.net) drops about 1 in 20-30 new connections: the request just hangs. Normal answers take ~250 ms.
Measured 11-14 Nov: 80 of 2459 minutes had a 1.5-30 s answer even with the server idle. It is the hosting network, not the app, so we can only make the app recover faster.
Today: `src/lib/resilient-fetch.ts` waits 4 s (`FIRST_ANSWER_MS`) for a read, then ABORTS it and tries once more. So every bad moment costs Aman 4+ s, and a read that was slow-but-working gets killed.

## Fix: "hedged" reads (read the file's comments first, keep its safety rules)
In `src/lib/resilient-fetch.ts`:
1. For reads (GET/HEAD) only: start the request. If no response headers after `HEDGE_MS = 1200`, start a SECOND identical request on a fresh connection WITHOUT aborting the first. Whichever answers first wins; abort the other. If both are still silent at `GIVE_UP_MS = 4000` after the start, start a third (last) attempt and wait for any of the three.
2. If one attempt FAILS (network error) while another is still running, wait for the other; only throw when all attempts failed.
3. The caller's own `init.signal` abort must still cancel everything and throw (as today).
4. The timers only cover "until headers arrive" (as today): once a response is returned, never cut the body download.
5. Writes: unchanged (never re-sent except the existing never-connected case).
6. Keep the `console.warn` but make it one short line per hedge (include attempt number and path without query).
7. Update the top comment with the new numbers.

Also: the SERVER side reads hit the same dead connections (Vercel functions). Find the shared server-side Supabase client helpers in `src/lib/supabase/server.ts` and `src/lib/server/*.ts` (`createClient(url, key, ...)` / `createServerClient`) and pass `global: { fetch: resilientFetch }` where it is a simple one-line add. List every file you changed and every one you skipped (and why) in SELF-CHECK.md. Do not touch `src/lib/supabase/middleware.ts` / proxy auth code.

## Test (required)
`scripts/test-resilient-fetch.mjs` with node `assert` (bundle the .ts with `npx esbuild src/lib/resilient-fetch.ts --format=esm --outfile=<tmp>.mjs`, delete tmp after), using a FAKE base fetch with controllable delays (use small numbers via an exported option, e.g. `makeResilientFetch(base, { hedgeMs: 50, giveUpMs: 150 })`, defaults 1200/4000):
- fast answer -> 1 call only
- first hangs forever, second answers -> result from second, total time ~hedgeMs + second's time, first got aborted
- first answers slowly (after hedge started) before the second -> first's result used, second aborted
- first errors, second answers -> second's result
- all attempts error -> throws
- caller aborts -> throws, all attempts aborted
- POST never hedged (1 call even if slow)

## Proof
Test output, `npx tsc --noEmit` clean, eslint 0 errors on changed files, `npm run build` with fake env on the command line (do NOT edit config files):
PowerShell: `$env:NEXT_PUBLIC_SUPABASE_URL="https://placeholder.supabase.co"; $env:NEXT_PUBLIC_SUPABASE_ANON_KEY="x"; $env:SUPABASE_SERVICE_ROLE_KEY="x"; npm run build`
