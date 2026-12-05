import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { amountDue } from "@/lib/fee-math"
import { todayInIndia } from "@/lib/automation"
import {
  DEFAULT_FEE_REMINDER_SETTINGS,
  plannedDates,
  type FeeReminderSettings,
} from "@/lib/fee-reminder-schedule"

// Fee reminders page (Aman 5 Dec): what is planned, what already went out, his own dates.
// Runs as the signed-in coach, so the database rules (RLS) keep every row to his own clients.

async function coachOr401() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single()
  if (me?.role !== "coach") return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) } as const
  return { supabase, user } as const
}

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)

export async function GET() {
  const c = await coachOr401()
  if ("error" in c) return c.error
  const { supabase, user } = c
  const today = todayInIndia()

  const { data: settingRow } = await supabase
    .from("fee_reminder_settings")
    .select("days_before, days_late, send_due")
    .eq("coach_id", user.id)
    .maybeSingle()
  const settings: FeeReminderSettings = settingRow
    ? { days_before: settingRow.days_before, days_late: settingRow.days_late, send_due: settingRow.send_due }
    : DEFAULT_FEE_REMINDER_SETTINGS

  const [{ data: fees }, { data: clients }, { data: overrides }, { data: logs }] = await Promise.all([
    supabase.from("fees").select("id, client_id, amount, amount_paid, due_date, status").in("status", ["pending", "overdue"]),
    supabase.from("clients").select("id, user_id, package_name, status, profile:profiles!user_id(name, phone)"),
    supabase.from("fee_reminder_overrides").select("fee_id, send_on"),
    supabase
      .from("reminder_log")
      .select("id, client_id, reminder_type, status, error, sent_at")
      .like("reminder_type", "fee_%")
      .order("sent_at", { ascending: false })
      .limit(60),
  ])

  type ClientRow = { id: string; package_name: string | null; status: string | null; profile: { name: string | null; phone: string | null } | { name: string | null; phone: string | null }[] | null }
  const clientById = new Map<string, { name: string; phone: string | null; pkg: string | null; active: boolean }>()
  for (const cl of (clients ?? []) as unknown as ClientRow[]) {
    const p = Array.isArray(cl.profile) ? cl.profile[0] : cl.profile
    clientById.set(cl.id, { name: p?.name ?? "Client", phone: p?.phone ?? null, pkg: cl.package_name, active: cl.status === "active" })
  }
  const sendOnByFee = new Map((overrides ?? []).map((o) => [o.fee_id as string, o.send_on as string]))

  // stages already sent per bill, from the log ("fee_<feeId>_<stage>|wa:ok")
  const sentStages = new Map<string, Set<string>>()
  for (const l of logs ?? []) {
    const m = String(l.reminder_type).split("|")[0].match(/^fee_(.+)_(before|due|late)$/)
    if (m && l.status === "sent") sentStages.set(m[1], (sentStages.get(m[1]) ?? new Set()).add(m[2]))
  }

  const upcoming = (fees ?? [])
    .filter((f) => amountDue(f) > 0)
    .map((f) => {
      const cl = clientById.get(f.client_id)
      const custom = sendOnByFee.get(f.id) ?? null
      const sent = sentStages.get(f.id) ?? new Set<string>()
      // next message not yet sent that is today or later (a missed one still goes on the next daily run)
      const planned = plannedDates(f.due_date, settings, custom).filter((p) => !sent.has(p.stage) && p.date >= today)
      const next = planned[0] ?? null
      return {
        feeId: f.id,
        clientId: f.client_id,
        name: cl?.name ?? "Client",
        phone: cl?.phone ?? null,
        active: cl?.active ?? false,
        amountDue: amountDue(f),
        dueDate: f.due_date,
        custom,
        next,
      }
    })
    .filter((u) => u.active)
    .sort((a, b) => (a.next?.date ?? "9999").localeCompare(b.next?.date ?? "9999"))

  const sentLog = (logs ?? []).map((l) => {
    const cl = l.client_id ? clientById.get(l.client_id as string) : null
    const stage = String(l.reminder_type).split("|")[0].split("_").pop()
    return {
      id: l.id,
      name: cl?.name ?? "Client",
      stage,
      status: l.status,
      error: l.error,
      sentAt: l.sent_at,
    }
  })

  return NextResponse.json({
    today,
    // the master switch lives in Vercel (FEE_REMINDERS_ENABLED); this page only shows it, never turns it on
    live: process.env.FEE_REMINDERS_ENABLED === "true",
    settings,
    upcoming,
    sentLog,
  })
}

export async function PUT(req: Request) {
  const c = await coachOr401()
  if ("error" in c) return c.error
  const { supabase, user } = c
  const body = (await req.json().catch(() => ({}))) as Partial<FeeReminderSettings>
  const before = Number(body.days_before)
  const late = Number(body.days_late)
  if (!Number.isInteger(before) || before < 0 || before > 14) return NextResponse.json({ error: "Days before must be 0 to 14" }, { status: 400 })
  if (!Number.isInteger(late) || late < 1 || late > 60) return NextResponse.json({ error: "Days overdue must be 1 to 60" }, { status: 400 })
  const { error } = await supabase.from("fee_reminder_settings").upsert({
    coach_id: user.id,
    days_before: before,
    days_late: late,
    send_due: body.send_due !== false,
    updated_at: new Date().toISOString(),
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

export async function POST(req: Request) {
  const c = await coachOr401()
  if ("error" in c) return c.error
  const { supabase, user } = c
  const body = (await req.json().catch(() => ({}))) as { feeId?: string; sendOn?: string | null }
  if (!body.feeId) return NextResponse.json({ error: "Missing fee" }, { status: 400 })
  if (body.sendOn === null) {
    const { error } = await supabase.from("fee_reminder_overrides").delete().eq("fee_id", body.feeId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }
  if (!isDate(body.sendOn)) return NextResponse.json({ error: "Pick a date" }, { status: 400 })
  const { error } = await supabase.from("fee_reminder_overrides").upsert({ fee_id: body.feeId, coach_id: user.id, send_on: body.sendOn })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
