import { NextResponse } from "next/server"
import {
  automationSupabase as db,
  isAuthorizedAutomationRequest,
  todayInIndia,
} from "@/lib/automation"
import { amountDue } from "@/lib/fee-math"
import { feeReminderText, sendFeeReminder, type FeeReminderStage } from "@/lib/whatsapp"
import { SITE_URL } from "@/lib/site"
import { logOutbound } from "@/lib/server/outbound-log"
import { stageOnDay, DEFAULT_FEE_REMINDER_SETTINGS, type FeeReminderSettings } from "@/lib/fee-reminder-schedule"

// Daily job (Vercel cron): fee reminders before, on and after the due date.
//  Aman's rule (WhatsApp 2026-10-14 23:44): before = 3 days before ("will be due"), due = due day ("is due"),
//  late = 1 week after ("has been overdue").
// Only the latest stage that applies is sent, once per bill (tracked in reminder_log), so a bill
// that is already 10 days late gets one overdue message, not three.
// Sending stays OFF until FEE_REMINDERS_ENABLED=true; otherwise this only lists who would be messaged.
const ORDER: FeeReminderStage[] = ["before", "due", "late"]

// dd-MM-yyyy, same as Aman's manual messages (quick-manage.ts) and the check-in reminder.
function prettyDate(iso: string): string {
  return `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`
}

async function run(request: Request) {
  if (!isAuthorizedAutomationRequest(request)) {
    return NextResponse.json({ error: "Unauthorized automation request" }, { status: 401 })
  }

  const url = new URL(request.url)
  const live = process.env.FEE_REMINDERS_ENABLED === "true" && url.searchParams.get("dryRun") !== "1"
  const rawDate = url.searchParams.get("date")
  const today = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayInIndia()

  const { data: fees, error } = await db
    .from("fees")
    .select("id, client_id, amount, amount_paid, due_date, status, token")
    .in("status", ["pending", "overdue"])
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const open = (fees ?? []).filter((f) => amountDue(f) > 0)
  if (!open.length) return NextResponse.json({ today, live, results: [] })

  const clientIds = [...new Set(open.map((f) => f.client_id))]
  const [{ data: clients }, { data: logs }] = await Promise.all([
    db.from("clients").select("id, user_id, coach_id, package_name, status").in("id", clientIds),
    db.from("reminder_log").select("reminder_type").like("reminder_type", "fee_%").in("client_id", clientIds),
  ])
  const userIds = (clients ?? []).map((c) => c.user_id).filter(Boolean)
  const { data: profiles } = userIds.length
    ? await db.from("profiles").select("id, name, phone, notifications_enabled").in("id", userIds)
    : { data: [] }

  // Aman's own numbers (page /fee-reminders). Tables missing or empty = his original rule (3 before, due day, 7 late).
  const [{ data: settingRows }, { data: overrideRows }] = await Promise.all([
    db.from("fee_reminder_settings").select("coach_id, days_before, days_late, send_due"),
    db.from("fee_reminder_overrides").select("fee_id, send_on").in("fee_id", open.map((f) => f.id)),
  ])
  const settingsByCoach = new Map<string, FeeReminderSettings>((settingRows ?? []).map((r) => [r.coach_id as string, r as FeeReminderSettings]))
  const sendOnByFee = new Map<string, string>((overrideRows ?? []).map((r) => [r.fee_id as string, r.send_on as string]))

  const clientById = new Map((clients ?? []).map((c) => [c.id, c]))
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]))
  const sent = new Set((logs ?? []).map((l) => String(l.reminder_type).split("|")[0]))

  const results: { feeId: string; stage: string | null; status: string }[] = []

  for (const fee of open) {
    const client = clientById.get(fee.client_id)
    const stage = stageOnDay(
      today,
      fee.due_date,
      settingsByCoach.get((client as { coach_id?: string } | undefined)?.coach_id ?? "") ?? DEFAULT_FEE_REMINDER_SETTINGS,
      sendOnByFee.get(fee.id),
    )
    if (!stage) {
      results.push({ feeId: fee.id, stage: null, status: "not_in_window" })
      continue
    }
    const key = `fee_${fee.id}_${stage}`
    // Already sent this stage, or a later one (never send an earlier stage after a later one).
    // A custom send date means ONE message for that bill: any earlier stage already sent counts.
    const laterDone = (sendOnByFee.has(fee.id) ? ORDER : ORDER.slice(ORDER.indexOf(stage))).some((s) => sent.has(`fee_${fee.id}_${s}`))
    if (laterDone) {
      results.push({ feeId: fee.id, stage, status: "already_sent" })
      continue
    }

    const profile = profileById.get(client?.user_id ?? "")
    const phone = profile?.phone?.replace(/\D/g, "") ?? ""
    if (client?.status && client.status !== "active") {
      results.push({ feeId: fee.id, stage, status: "client_not_active" })
      continue
    }
    if (profile?.notifications_enabled === false) {
      results.push({ feeId: fee.id, stage, status: "notifications_off" })
      continue
    }
    if (!phone) {
      results.push({ feeId: fee.id, stage, status: "no_phone" })
      continue
    }
    if (!live) {
      results.push({ feeId: fee.id, stage, status: "would_send" })
      continue
    }

    const res = await sendFeeReminder(
      phone,
      profile?.name ?? "",
      client?.package_name || "",
      prettyDate(fee.due_date),
      stage,
      fee.token ? `${SITE_URL}/bill/${fee.token}` : undefined,
    )
    const ok = res.success && !res.dryRun
    if (ok) {
      // message_id + phone let the webhook mark it delivered/failed (3 Nov: "accepted" was all we knew)
      const link = fee.token ? `${SITE_URL}/bill/${fee.token}` : `${SITE_URL}/payments`
      await logOutbound(
        { client_id: fee.client_id, phone, reminder_type: `${key}|wa:ok`, message_id: res.messageId ?? null, status: "sent", error: null },
        feeReminderText(profile?.name ?? "", client?.package_name || "", prettyDate(fee.due_date), stage, link),
      )
      sent.add(key)
    }
    results.push({ feeId: fee.id, stage, status: ok ? "sent" : "failed" })
  }

  return NextResponse.json({ today, live, results })
}

export const GET = run
export const POST = run
