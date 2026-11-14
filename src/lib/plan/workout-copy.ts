import type { WorkoutDay, WorkoutRow } from "./types"

/**
 * Copies one workout row from `fromDayId` to the end of `toDayId`'s rows
 * with `newId` and no superset `group`.
 * Returns `days` unchanged if `fromDayId`, `toDayId`, or `rowId` is not found,
 * or if `fromDayId === toDayId`.
 */
export function copyRowToDay(
  days: WorkoutDay[],
  fromDayId: string,
  rowId: string,
  toDayId: string,
  newId: string
): WorkoutDay[] {
  if (!days || fromDayId === toDayId) return days
  const fromDay = days.find((d) => d.id === fromDayId)
  const toDay = days.find((d) => d.id === toDayId)
  if (!fromDay || !toDay) return days
  const row = fromDay.rows.find((r) => r.id === rowId)
  if (!row) return days

  const cloned: WorkoutRow = structuredClone(row)
  cloned.id = newId
  delete cloned.group

  return days.map((d) =>
    d.id === toDayId ? { ...d, rows: [...d.rows, cloned] } : d
  )
}
