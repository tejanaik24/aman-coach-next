import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { amountDue, finalAmount } from "@/lib/fee-math"

export type PaymentTargetKind = "invoice" | "fee"

export type PaymentTarget = {
  id: string
  kind: PaymentTargetKind
  clientId: string
  amount: number
  fullAmount?: number
  status: "pending" | "paid" | "overdue"
}

type TargetRow = {
  id: string
  client_id: string
  total_amount?: number
  amount?: number
  amount_paid?: number
  status: PaymentTarget["status"]
}

function serviceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Supabase service credentials are not configured")
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

export async function getOwnedPaymentTarget(
  userId: string,
  kind: PaymentTargetKind,
  targetId: string
): Promise<PaymentTarget | null> {
  const supabase = serviceClient()
  const table = kind === "invoice" ? "invoices" : "fees"
  const selectCols = kind === "invoice" ? "id, client_id, total_amount, amount, status" : "id, client_id, amount, amount_paid, status"
  const { data, error } = await supabase
    .from(table)
    .select(selectCols)
    .eq("id", targetId)
    .maybeSingle()

  if (error) throw new Error(`Unable to load payment record: ${error.message}`)
  if (!data) return null

  const row = data as unknown as TargetRow
  const { data: access, error: accessError } = await supabase
    .from("clients")
    .select("id")
    .eq("id", row.client_id)
    .or(`user_id.eq.${userId},coach_id.eq.${userId}`)
    .maybeSingle()
  if (accessError) throw new Error(`Unable to verify payment access: ${accessError.message}`)
  if (!access) return null

  const fullAmt = Number(kind === "invoice" ? row.total_amount : finalAmount(row))
  const amount = kind === "invoice" ? fullAmt : amountDue(row)
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Payment record has an invalid amount")

  return { id: row.id, kind, clientId: row.client_id, amount, fullAmount: fullAmt, status: row.status }
}

export async function getPaymentTarget(
  kind: PaymentTargetKind,
  targetId: string
): Promise<PaymentTarget | null> {
  const supabase = serviceClient()
  const table = kind === "invoice" ? "invoices" : "fees"
  const selectCols = kind === "invoice" ? "id, client_id, total_amount, amount, status" : "id, client_id, amount, amount_paid, status"
  const { data, error } = await supabase
    .from(table)
    .select(selectCols)
    .eq("id", targetId)
    .maybeSingle()

  if (error) throw new Error(`Unable to load payment record: ${error.message}`)
  if (!data) return null

  const row = data as unknown as TargetRow
  const fullAmt = Number(kind === "invoice" ? row.total_amount : finalAmount(row))
  const amount = kind === "invoice" ? fullAmt : amountDue(row)
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Payment record has an invalid amount")

  return { id: row.id, kind, clientId: row.client_id, amount, fullAmount: fullAmt, status: row.status }
}

/** Public bill link (/bill/[token]): the token itself is the proof, and it can only pay its own fee */
export async function getBillPaymentTarget(token: string): Promise<PaymentTarget | null> {
  if (!token || token.length < 8) return null
  const { data, error } = await serviceClient().from("fees").select("id").eq("token", token).maybeSingle()
  if (error) throw new Error(`Unable to load bill: ${error.message}`)
  return data ? getPaymentTarget("fee", data.id) : null
}

export async function markPaymentTargetPaid(
  target: PaymentTarget,
  orderId: string,
  paymentId: string
): Promise<boolean> {
  const supabase = serviceClient()
  const paidAt = new Date().toISOString()

  if (target.kind === "invoice") {
    const { data, error } = await supabase
      .from("invoices")
      .update({ status: "paid", paid_at: paidAt })
      .eq("id", target.id)
      .neq("status", "paid")
      .select("id")
      .maybeSingle()
    if (error) throw new Error(`Unable to update invoice: ${error.message}`)
    if (!data) return false

    const { error: paymentError } = await supabase.from("payments").insert({
      invoice_id: target.id,
      client_id: target.clientId,
      amount: target.amount,
      payment_method: "Razorpay",
      transaction_ref: paymentId,
    })
    if (paymentError) throw new Error(`Unable to record payment: ${paymentError.message}`)
    return true
  }

  const { data, error } = await supabase
    .from("fees")
    .update({
      status: "paid",
      paid_date: paidAt.slice(0, 10),
      amount_paid: target.fullAmount ?? target.amount,
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
    })
    .eq("id", target.id)
    .neq("status", "paid")
    .select("id")
    .maybeSingle()
  if (error) throw new Error(`Unable to update fee: ${error.message}`)
  return Boolean(data)
}
