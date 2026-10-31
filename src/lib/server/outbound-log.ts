import { automationSupabase as admin } from "@/lib/automation"

type LogRow = {
  client_id: string | null
  phone: string
  reminder_type: string
  message_id: string | null
  status: "sent" | "failed"
  error: string | null
}

/**
 * Logs a WhatsApp message we sent, with its text (body) for the Messages chat view; ticks come from the webhook.
 * Older DBs without the body column still get the row.
 */
export async function logOutbound(row: LogRow, body: string) {
  const rec = { ...row, sent_at: new Date().toISOString() }
  const { error } = await admin.from("reminder_log").insert({ ...rec, body })
  if (error) await admin.from("reminder_log").insert(rec)
}
