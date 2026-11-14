import type { DietRow, Line } from "./types"

export const plainText = (s: string): string =>
  s.replace(/\*+/g, "").replace(/\[([^\]]*)\]\([^)\s]+\)/g, "$1")

export const isOrBanner = (r: DietRow): boolean =>
  r.type === "banner" && /^\*?OR\b/i.test(plainText(r.label || "").trim())

export const normMealLabel = (s: string): string =>
  s.trim().toLowerCase().replace(/\s+/g, " ")

/**
 * Normalizes Option tags and OR banners for meals in a diet plan:
 * - Groups meal rows by label (case/space-insensitive) that have an option set
 * - If a group has 1 meal left: clears its option and removes adjacent OR banner(s)
 * - If 2+ left: renumbers Option 1..N in row order and rewrites their OR banner text
 * - Preserves non-OR banners and other meals untouched
 */
export function normalizeMealOptions(rows: DietRow[]): DietRow[] {
  const result: DietRow[] = rows.map((r) => structuredClone(r))

  // Find all meal rows that have an option set
  const optionMealsByGroup = new Map<string, number[]>()
  result.forEach((r, idx) => {
    if (r.type === "meal" && r.option && r.option.trim()) {
      const key = normMealLabel(r.label)
      const list = optionMealsByGroup.get(key) || []
      list.push(idx)
      optionMealsByGroup.set(key, list)
    }
  })

  const indicesToRemove = new Set<number>()

  for (const [, mealIndices] of optionMealsByGroup) {
    if (mealIndices.length === 1) {
      // Exactly 1 meal left with option in this group: clear option and remove adjacent OR banner(s)
      const mealIdx = mealIndices[0]
      result[mealIdx].option = ""

      // Check immediately before
      let before = mealIdx - 1
      while (before >= 0 && isOrBanner(result[before])) {
        indicesToRemove.add(before)
        before--
      }
      // Check immediately after
      let after = mealIdx + 1
      while (after < result.length && isOrBanner(result[after])) {
        indicesToRemove.add(after)
        after++
      }
    } else if (mealIndices.length >= 2) {
      const N = mealIndices.length
      const orText = `*OR (Either Complete ${Array.from(
        { length: N },
        (_, k) => `Option ${k + 1}`
      ).join(" OR Complete ")})*`

      // Renumber options 1..N
      mealIndices.forEach((idx, optIdx) => {
        result[idx].option = `Option ${optIdx + 1}`
      })

      // Update OR banners between consecutive meals in this group
      for (let m = 0; m < mealIndices.length - 1; m++) {
        const start = mealIndices[m]
        const end = mealIndices[m + 1]
        const orBannerIndices: number[] = []
        for (let i = start + 1; i < end; i++) {
          if (isOrBanner(result[i])) {
            orBannerIndices.push(i)
          }
        }
        if (orBannerIndices.length > 0) {
          result[orBannerIndices[0]].label = orText
          for (let b = 1; b < orBannerIndices.length; b++) {
            indicesToRemove.add(orBannerIndices[b])
          }
        }
      }

    }
  }

  return result.filter((_, idx) => !indicesToRemove.has(idx))
}

export type CopyItemSelector =
  | "all"
  | number
  | number[]
  | { type: "supplement"; index: number }

/**
 * Copies food items or supplements from one meal to another in the diet plan.
 * - If selector is "all", deep copies all foods and supplements to target meal.
 * - If selector is number or number[], deep copies those foods to target meal's items.
 * - If selector is { type: "supplement", index }, deep copies that supplement to target meal's supplements.
 * Preserves the target meal's name and time/sub.
 */
export function copyItemsToMeal(
  rows: DietRow[],
  fromRowId: string,
  selector: CopyItemSelector,
  toRowId: string
): DietRow[] {
  const fromRow = rows.find((r) => r.id === fromRowId)
  const toRow = rows.find((r) => r.id === toRowId)
  if (!fromRow || !toRow || fromRow.type !== "meal" || toRow.type !== "meal") {
    return rows
  }

  if (selector === "all") {
    const clonedItems = (fromRow.items || []).map((it) => structuredClone(it))
    const clonedSups = (fromRow.supplements || []).map((s) => structuredClone(s))
    toRow.items = [...(toRow.items || []), ...clonedItems]
    toRow.supplements = [...(toRow.supplements || []), ...clonedSups]
  } else if (typeof selector === "number" || Array.isArray(selector)) {
    const indices = Array.isArray(selector) ? selector : [selector]
    const clonedItems: Line[] = []
    for (const idx of indices) {
      if (fromRow.items && fromRow.items[idx]) {
        clonedItems.push(structuredClone(fromRow.items[idx]))
      }
    }
    toRow.items = [...(toRow.items || []), ...clonedItems]
  } else if (typeof selector === "object" && selector.type === "supplement") {
    if (fromRow.supplements && fromRow.supplements[selector.index]) {
      toRow.supplements = [
        ...(toRow.supplements || []),
        structuredClone(fromRow.supplements[selector.index]),
      ]
    }
  }

  return rows
}
