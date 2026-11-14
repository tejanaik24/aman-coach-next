# SELF-CHECK: Copy one exercise to another day

## 1. Files Created / Modified
- `src/lib/plan/workout-copy.ts`: Pure function `copyRowToDay(days, fromDayId, rowId, toDayId, newId)` that appends a deep copy of the exercise row to the end of the target day's rows with `newId` and removes `group` (superset tag). Returns `days` unchanged if any ID is unknown or if `fromDayId === toDayId`.
- `src/components/plan/PlanEditor.tsx`: Added `"Copy to another day..."` to workout `rowActions` when the plan has 2+ days. Opens the `actions` sheet listing the other days by their title (falling back to `"Day N"`), calls `copyRowToDay` inside `data()`, and shows toast `"Copied to DAY N"`.
- `src/components/plan/sheets.tsx`: In `ActionSheet`, called `onClose()` before `a.run()` so an action that opens a nested `ActionSheet` (like `"Copy to another day..."` or `"Copy whole meal to..."`) is not immediately closed.
- `scripts/test-workout-copy.mjs`: Unit test suite using `node:assert`.

## 2. Unit Test Output (`node scripts/test-workout-copy.mjs`)
```text
=== Testing Workout Copy Row to Day ===
✔ PASS: (1) Copy appends to end of target day, new id, no group, deep cloned, source unchanged
✔ PASS: (2) Unknown ids and same-day return days unchanged

ALL WORKOUT COPY TESTS PASSED!
```

## 3. TypeScript Check (`npx tsc --noEmit`)
```text
Command exited with code 0 (0 errors).
```

## 4. ESLint Check (`npx eslint src/lib/plan/workout-copy.ts src/components/plan/PlanEditor.tsx src/components/plan/sheets.tsx scripts/test-workout-copy.mjs`)
```text
✖ 10 problems (0 errors, 10 warnings)
Command exited with code 0.
```

## 5. Production Build (`npm run build` with fake env on command line)
Command run:
```powershell
$env:NEXT_PUBLIC_SUPABASE_URL="https://placeholder.supabase.co"; $env:NEXT_PUBLIC_SUPABASE_ANON_KEY="x"; $env:SUPABASE_SERVICE_ROLE_KEY="x"; npm run build
```
Output:
```text
▲ Next.js 16.3.3 (webpack)
✓ Running next.config.ts took 177ms
  Creating an optimized production build ...
✓ Compiled successfully in 52s
  Running TypeScript ...
  Finished TypeScript in 25.0s ...
✓ Generating static pages using 15 workers (86/86) in 3.5s
  Finalizing page optimization ...
Command exited with code 0.
```
