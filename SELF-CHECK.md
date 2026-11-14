# SELF-CHECK: Aman Coach App - Instant Tap Feedback & Prefetch

## Overview
- Branch: `aman-14nov-c`
- Target: Replace non-prefetching `router.push` handlers on coach Home dashboard with `<Link>` components, and add instant top progress bar feedback on navigation.
- No database changes, no .env files created, no external dependencies added.

---

## 6 Navigation Spots (Before -> After)

### Spot 1: Messages Quick Action Button
- **Before** (`src/app/(coach)/dashboard/page.tsx:707-714`):
  ```tsx
  <button
    type="button"
    onClick={() => router.push("/messages")}
    aria-label="Messages"
    className="w-[58px] h-[58px] rounded-full bg-[#201C19] text-white flex items-center justify-center cursor-pointer hover:bg-white/10 active:scale-95 transition-all"
  >
    <MessageCircle className="w-5 h-5 text-white" />
  </button>
  ```
- **After** (`src/app/(coach)/dashboard/page.tsx:707-714`):
  ```tsx
  <Link
    href="/messages"
    prefetch
    aria-label="Messages"
    className="w-[58px] h-[58px] rounded-full bg-[#201C19] text-white flex items-center justify-center cursor-pointer hover:bg-white/10 active:scale-95 transition-all"
  >
    <MessageCircle className="w-5 h-5 text-white" />
  </Link>
  ```

### Spot 2: Links Section (`/checkins`, `/submissions`, `/coach/schedule`)
- **Before** (`src/app/(coach)/dashboard/page.tsx:1007-1016`):
  ```tsx
  {[
    { href: "/checkins", label: "All check-ins" },
    { href: "/submissions", label: "Questionnaires, forms & enquiries" },
    { href: "/coach/schedule", label: "Call bookings" },
  ].map((l) => (
    <button
      key={l.href}
      type="button"
      onClick={() => router.push(l.href)}
      className="w-full h-13 rounded-2xl bg-[#201C19] hover:bg-white/10 text-white font-medium text-sm px-4 flex items-center justify-between cursor-pointer min-h-[44px] transition-colors"
    >
      <span>{l.label}</span>
      <ChevronRight className="w-4 h-4 text-[#9A918A] shrink-0" />
    </button>
  ))}
  ```
- **After** (`src/app/(coach)/dashboard/page.tsx:1007-1016`):
  ```tsx
  {[
    { href: "/checkins", label: "All check-ins" },
    { href: "/submissions", label: "Questionnaires, forms & enquiries" },
    { href: "/coach/schedule", label: "Call bookings" },
  ].map((l) => (
    <Link
      key={l.href}
      href={l.href}
      prefetch
      className="w-full h-13 rounded-2xl bg-[#201C19] hover:bg-white/10 text-white font-medium text-sm px-4 flex items-center justify-between cursor-pointer min-h-[44px] transition-colors"
    >
      <span>{l.label}</span>
      <ChevronRight className="w-4 h-4 text-[#9A918A] shrink-0" />
    </Link>
  ))}
  ```

### Spot 3: Tile Sheet - Client Header/Name Row
- **Before** (`src/app/(coach)/dashboard/page.tsx:1079-1086`):
  ```tsx
  <button
    type="button"
    onClick={() => r.clientId && router.push(`/clients/${r.clientId}`)}
    className="text-left w-full cursor-pointer"
  >
    <p className="text-base font-semibold leading-tight text-white">{r.name}</p>
    <p className="text-sm text-[#B8B0A9] mt-1">{r.reason}</p>
  </button>
  ```
- **After** (`src/app/(coach)/dashboard/page.tsx:1079-1093`):
  ```tsx
  {r.clientId ? (
    <Link
      href={`/clients/${r.clientId}`}
      prefetch={false}
      className="text-left w-full block cursor-pointer"
    >
      <p className="text-base font-semibold leading-tight text-white">{r.name}</p>
      <p className="text-sm text-[#B8B0A9] mt-1">{r.reason}</p>
    </Link>
  ) : (
    <div className="text-left w-full">
      <p className="text-base font-semibold leading-tight text-white">{r.name}</p>
      <p className="text-sm text-[#B8B0A9] mt-1">{r.reason}</p>
    </div>
  )}
  ```

### Spot 4: Tile Sheet - "Open plans" Action Button
- **Before** (`src/app/(coach)/dashboard/page.tsx:1090-1098`):
  ```tsx
  <button
    type="button"
    disabled={!r.clientId}
    onClick={() => r.clientId && router.push(`/clients/${r.clientId}?tab=plans`)}
    className="h-12 rounded-xl bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 min-h-[44px]"
  >
    Open plans
  </button>
  ```
- **After** (`src/app/(coach)/dashboard/page.tsx:1097-1112`):
  ```tsx
  r.clientId ? (
    <Link
      href={`/clients/${r.clientId}?tab=plans`}
      prefetch={false}
      className="h-12 rounded-xl bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
    >
      Open plans
    </Link>
  ) : (
    <div
      aria-disabled="true"
      className="h-12 rounded-xl bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 opacity-40 min-h-[44px]"
    >
      Open plans
    </div>
  )
  ```

### Spot 5: Tile Sheet - "Renew" Action Button
- **Before** (`src/app/(coach)/dashboard/page.tsx:1139-1145`):
  ```tsx
  <button
    type="button"
    onClick={() => r.clientId && router.push(`/clients/${r.clientId}?renew=true`)}
    className="h-12 rounded-xl bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
  >
    Renew
  </button>
  ```
- **After** (`src/app/(coach)/dashboard/page.tsx:1154-1169`):
  ```tsx
  r.clientId ? (
    <Link
      href={`/clients/${r.clientId}?renew=true`}
      prefetch={false}
      className="h-12 rounded-xl bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
    >
      Renew
    </Link>
  ) : (
    <div
      aria-disabled="true"
      className="h-12 rounded-xl bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 opacity-40 min-h-[44px]"
    >
      Renew
    </div>
  )
  ```

### Spot 6: Tile Sheet - Default "Open" Action Button
- **Before** (`src/app/(coach)/dashboard/page.tsx:1147-1155`):
  ```tsx
  <button
    type="button"
    disabled={!r.clientId}
    onClick={() => r.clientId && router.push(`/clients/${r.clientId}`)}
    className="h-12 rounded-xl bg-white/10 text-white font-bold text-sm cursor-pointer disabled:opacity-40 min-h-[44px]"
  >
    Open
  </button>
  ```
- **After** (`src/app/(coach)/dashboard/page.tsx:1171-1186`):
  ```tsx
  r.clientId ? (
    <Link
      href={`/clients/${r.clientId}`}
      prefetch={false}
      className="h-12 rounded-xl bg-white/10 text-white font-bold text-sm flex items-center justify-center cursor-pointer min-h-[44px]"
    >
      Open
    </Link>
  ) : (
    <div
      aria-disabled="true"
      className="h-12 rounded-xl bg-white/10 text-white font-bold text-sm flex items-center justify-center opacity-40 min-h-[44px]"
    >
      Open
    </div>
  )
  ```

---

## Instant Feedback Progress Bar Component
- Created `src/components/shared/NavigationProgressBar.tsx`:
  - Listens on `document` click capturing internal `a[href^="/"]` navigation clicks (excluding external links, modifier clicks, download, target="_blank", or same route).
  - Triggers immediately within the frame of the click.
  - Automatically completes and resets when `pathname` / `searchParams` updates on route render.
  - Wrapped in `<Suspense fallback={null}>` to prevent Next.js client deopt.
  - Includes an 8-second safety auto-reset timer.
  - Styled with 2.5px height, `#FF6A1A` accent orange, and `z-[99999]`.
- Mounted in `src/app/(coach)/layout.tsx`.

---

## Verification Proof

### 1. `git grep -n "router.push" "src/app/(coach)/dashboard/page.tsx"`
Command:
```powershell
git grep -n "router.push" "src/app/(coach)/dashboard/page.tsx"
```
Output:
```
(Exit code 1 - No matches found)
```

### 2. `npx tsc --noEmit`
Command:
```powershell
npx tsc --noEmit
```
Output:
```
(Exit code 0 - Clean, no errors)
```

### 3. ESLint on Changed Files
Command:
```powershell
npx eslint "src/app/(coach)/dashboard/page.tsx" "src/app/(coach)/layout.tsx" "src/components/shared/NavigationProgressBar.tsx"
```
Output:
```
✖ 5 problems (0 errors, 5 pre-existing warnings in dashboard/page.tsx)
Exit code 0.
```

### 4. Production Build with Fake Environment
Command:
```powershell
$env:NEXT_PUBLIC_SUPABASE_URL="https://placeholder.supabase.co"; $env:NEXT_PUBLIC_SUPABASE_ANON_KEY="x"; $env:SUPABASE_SERVICE_ROLE_KEY="x"; npm run build
```
Output:
```
✓ Compiled successfully in 47s
  Running TypeScript ...
  Finished TypeScript in 33.0s ...
  Collecting page data using 15 workers ...
  Generating static pages using 15 workers (86/86) in 6.1s
  Finalizing page optimization ...
  Collecting build traces ...
Exit code 0.
```
