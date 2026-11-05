import { NextResponse } from "next/server"
import { createClient as createServerClient } from "@/lib/supabase/server"
import { createClient as createAdminClient } from "@supabase/supabase-js"
import { SITE_URL } from "@/lib/site"
import { amountDue } from "@/lib/fee-math"
import { feeReminderText, sendFeeReminder, sendWhatsAppText, sendWhatsAppTemplate, type FeeReminderStage } from "@/lib/whatsapp"
import { logOutbound } from "@/lib/server/outbound-log"

// Coach taps "Remind" on a bill: the fee reminder goes from the business WhatsApp number
// (approved fee_reminder_* templates, bill link inside), not from Aman's own number (Aman 26 Oct).
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single()
  if (me?.role !== "coach") return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const { data: fee } = await supabase
    .from("fees")
    .select("id, client_id, amount, amount_paid, due_date, status, token")
    .eq("id", id)
    .maybeSingle()
  if (!fee) return NextResponse.json({ error: "Bill not found" }, { status: 404 })
  if (fee.status === "paid" || amountDue(fee) <= 0) return NextResponse.json({ error: "This bill is already paid" }, { status: 400 })

  // Same ownership rule as the login link: only this coach's own clients
  const { data: client } = await supabase
    .from("clients")
    .select("user_id, package_name")
    .eq("id", fee.client_id)
    .eq("coach_id", user.id)
    .maybeSingle()
  if (!client?.user_id) return NextResponse.json({ error: "Client not found" }, { status: 404 })

  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: profile } = await admin.from("profiles").select("name, phone").eq("id", client.user_id).maybeSingle()
  const phone = profile?.phone?.replace(/\D/g, "") ?? ""
  if (!phone) return NextResponse.json({ error: "Client has no phone number" }, { status: 400 })

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
  const stage: FeeReminderStage = fee.due_date < today ? "late" : fee.due_date === today ? "due" : "before"
  const d = fee.due_date
  const dueText = `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`
  const link = fee.token ? `${SITE_URL}/bill/${fee.token}` : `${SITE_URL}/payments`

  // ?preview=1: show Aman the exact message first, send nothing (Aman 26 Oct: "what the client will see")
  if (new URL(req.url).searchParams.get("preview")) {
    return NextResponse.json({ phone, text: feeReminderText(profile?.name ?? "", client.package_name || "", dueText, stage, link) })
  }

  // Aman edited the wording (4 Nov). Approved fee templates are fixed text, so an edited message goes as free text
  // inside the client's 24h window, else via akf_team_message ("Message from Team AKF: {text}", UTILITY).
  const body = (await req.json().catch(() => ({}))) as { text?: unknown }
  const custom = typeof body.text === "string" ? body.text.trim().slice(0, 1000) : ""
  let res
  let sentText = feeReminderText(profile?.name ?? "", client.package_name || "", dueText, stage, link)
  if (custom) {
    sentText = custom
    const { data: recent } = await admin
      .from("whatsapp_inbound")
      .select("id")
      .like("from_phone", `%${phone.slice(-10)}`) // profile phone may lack the 91
      .gte("received_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString())
      .limit(1)
    if (recent?.length) {
      res = await sendWhatsAppText(phone, custom)
    } else {
      // Meta rejects line breaks / long space runs inside template variables
      const oneLine = custom.replace(/\s*\n+\s*/g, " · ").replace(/\s{2,}/g, " ")
      res = await sendWhatsAppTemplate(phone, "akf_team_message", "en", [
        { type: "body", parameters: [{ type: "text", text: oneLine }] },
      ])
    }
  } else {
    res = await sendFeeReminder(phone, profile?.name ?? "", client.package_name || "", dueText, stage, link)
  }
  if (!res.success || res.dryRun) return NextResponse.json({ error: "WhatsApp did not send. Try again." }, { status: 502 })

  // message_id + phone let the webhook mark it delivered/failed (3 Nov: "accepted" was all we knew)
  await logOutbound(
    { client_id: fee.client_id, phone, reminder_type: `fee_${fee.id}_manual|wa:ok`, message_id: res.messageId ?? null, status: "sent", error: null },
    sentText,
  )
  return NextResponse.json({ ok: true })
}
