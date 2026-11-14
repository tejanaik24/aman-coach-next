# BRIEF: Aman coach app - Home taps must react instantly (job type: app code, small)

Folder: `C:\claude code\aman-14nov-gemini3` (git worktree, branch `aman-14nov-c`). Work ONLY here.
No .env.local on purpose. Never add one. Read `D:\Vyzma\_BRAIN\gemini-agent\LESSONS.md` first (rule 38!).
Write `SELF-CHECK.md` with proof. Do NOT deploy, push, git reset/checkout/restore, or message anyone. Commit on this branch when done.

## Problem (measured 14 Nov, phone speed, report: C:\claude code\aman-slow-hunt\tap-14nov\REPORT.md)
On the coach Home (`src/app/(coach)/dashboard/page.tsx`) 6 buttons navigate with `router.push` and NO prefetch and NO feedback:
lines ~709 (Messages), ~1010 (`l.href` links: /checkins, /submissions, /coach/schedule), ~1081, ~1093, ~1141, ~1150 (client rows in tile sheets).
Result: 430-760 ms with nothing changing on screen, Aman thinks the tap missed and taps again.
The bottom nav (`src/components/shared/CoachBottomNav.tsx`) uses `<Link prefetch>` + `router.prefetch` and reacts in 80-220 ms.

## Fix (root cause = no prefetch + no instant feedback)
1. Turn those 6 into `next/link` `<Link href=... prefetch>` (keep the exact same classes/look; a Link can carry the same className). Where the row also needs `r.clientId` guard, render a plain div when there is no clientId. If a spot must stay a button (e.g. inside another button - invalid HTML for Link), call `router.prefetch(href)` when it renders (useEffect) instead.
   - For the tile-sheet client rows (~1081-1150): prefetching every row is too many requests. Use `prefetch={false}` there BUT give instant feedback (step 2). Messages + the `l.href` links: `prefetch` on.
2. Instant feedback for every navigation started from Home: a thin orange top progress bar (2-3 px, accent orange used in the app, z above everything) that appears within one frame of the tap and disappears when the new route renders. Build it yourself, NO new npm package: a small client component in `src/components/shared/` mounted once in the coach layout `src/app/(coach)/layout.tsx`. Simple way: listen for clicks on `a[href^="/"]` (same-origin, not new-tab, not modifier keys, not same path) -> show bar; hide when `usePathname()`/`useSearchParams()` changes (wrap in Suspense if needed). Add a safety auto-hide after 8 s.
3. Do not change data loading, page-cache, or anything else on the page. Small diff.

## Proof
- `npx tsc --noEmit` clean, eslint 0 errors on changed files, `npm run build` with fake env on the command line (do NOT edit config files):
  PowerShell: `$env:NEXT_PUBLIC_SUPABASE_URL="https://placeholder.supabase.co"; $env:NEXT_PUBLIC_SUPABASE_ANON_KEY="x"; $env:SUPABASE_SERVICE_ROLE_KEY="x"; npm run build`
- In SELF-CHECK.md list each of the 6 spots: before -> after (file:line).
- `git grep -n "router.push" "src/app/(coach)/dashboard/page.tsx"` output after the change (should be empty or explained).
