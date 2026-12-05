import type { FeeReminderStage } from "@/lib/whatsapp"

export interface FeeReminderSettings {
  days_before: number
  days_late: number
  send_due: boolean
}

// Aman's original rule (14 Oct): 3 days before, on the due day, 1 week after. He can change it on /fee-reminders.
export const DEFAULT_FEE_REMINDER_SETTINGS: FeeReminderSettings = { days_before: 3, days_late: 7, send_due: true }

const DAY = 86400000
const ms = (iso: string) => new Date(iso + "T00:00:00Z").getTime()
export const addDaysIso = (iso: string, n: number) => new Date(ms(iso) + n * DAY).toISOString().slice(0, 10)
export const diffDays = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY)

/** Which stage fires on `today` for a bill due on `dueDate`, or null (same rule the daily job always used, with Aman's numbers). */
export function stageOnDay(today: string, dueDate: string, s: FeeReminderSettings, sendOn?: string | null): FeeReminderStage | null {
  const diff = diffDays(today, dueDate) // days from today to the due date (negative when late)
  if (sendOn) {
    // Custom date for this one bill: goes out on that day (or up to 2 days after, if a daily run was missed). Words follow the due date.
    const since = diffDays(sendOn, today)
    if (since < 0 || since > 2) return null
    return diff > 0 ? "before" : diff === 0 ? "due" : "late"
  }
  if (diff <= -s.days_late) return "late"
  if (diff < 0) return null
  if (diff === 0) return s.send_due ? "due" : null
  if (diff <= s.days_before) return "before"
  return null
}

/** Dates the automatic messages are planned for, in order, for one open bill. */
export function plannedDates(dueDate: string, s: FeeReminderSettings, sendOn?: string | null): { stage: FeeReminderStage; date: string }[] {
  if (sendOn) return [{ stage: sendOn < dueDate ? "before" : sendOn === dueDate ? "due" : "late", date: sendOn }]
  const out: { stage: FeeReminderStage; date: string }[] = []
  if (s.days_before > 0) out.push({ stage: "before", date: addDaysIso(dueDate, -s.days_before) })
  if (s.send_due) out.push({ stage: "due", date: dueDate })
  out.push({ stage: "late", date: addDaysIso(dueDate, s.days_late) })
  return out
}

export const STAGE_WORDS: Record<FeeReminderStage, string> = {
  before: "Before due date",
  due: "On due date",
  late: "Overdue",
}
