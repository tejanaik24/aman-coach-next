import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { resilientFetch } from "@/lib/resilient-fetch"
import { amountDue, finalAmount } from "@/lib/fee-math"
import { getRazorpayInstance } from "@/lib/razorpay"

export type PaymentTargetKind = "invoice" | "fee"

export type PaymentTarget = {
  id: string
  kind: PaymentTargetKind
  clientId: string
  amount: number
  fullAmount?: number
  status: "pending" | "paid" | "overdue"
  razorpayOrderId?: string | null
}

type TargetRow = {
  id: string
  client_id: string
  total_amount?: number
  amount?: number
  amount_paid?: number
  status: PaymentTarget["status"]
  razorpay_order_id?: string | null
}

function serviceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Supabase service credentials are not configured")
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: resilientFetch },
  })
}

export async function getOwnedPaymentTarget(
  userId: string,
  kind: PaymentTargetKind,
  targetId: string
): Promise<PaymentTarget | null> {
  const supabase = serviceClient()
  const table = kind === "invoice" ? "invoices" : "fees"
  const selectCols = kind === "invoice" ? "id, client_id, total_amount, amount, status" : "id, client_id, amount, amount_paid, status, razorpay_order_id"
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

  return { id: row.id, kind, clientId: row.client_id, amount, fullAmount: fullAmt, status: row.status, razorpayOrderId: row.razorpay_order_id }
}

export async function getPaymentTarget(
  kind: PaymentTargetKind,
  targetId: string
): Promise<PaymentTarget | null> {
  const supabase = serviceClient()
  const table = kind === "invoice" ? "invoices" : "fees"
  const selectCols = kind === "invoice" ? "id, client_id, total_amount, amount, status" : "id, client_id, amount, amount_paid, status, razorpay_order_id"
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

  return { id: row.id, kind, clientId: row.client_id, amount, fullAmount: fullAmt, status: row.status, razorpayOrderId: row.razorpay_order_id }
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

export async function saveFeeOrderId(feeId: string, orderId: string): Promise<void> {
  const supabase = serviceClient()
  const { error } = await supabase.from("fees").update({ razorpay_order_id: orderId }).eq("id", feeId)
  if (error) console.error(`Failed to save razorpay_order_id for fee ${feeId}:`, error.message)
}

export type FeeReconcileRow = {
  id: string
  client_id: string
  amount: number
  amount_paid?: number | null
  status: "pending" | "paid" | "overdue"
  razorpay_order_id: string
}

export async function reconcileFeeRows(
  rows: FeeReconcileRow[],
  fetchOrder: (orderId: string) => Promise<{ status: string; amount: number | string }>,
  fetchPayments: (orderId: string) => Promise<{ items?: Array<{ id: string; status: string }> }>,
  markPaid: (target: PaymentTarget, orderId: string, paymentId: string) => Promise<boolean>
): Promise<number> {
  let markedCount = 0
  for (const row of rows.slice(0, 20)) {
    try {
      if (row.status === "paid" || !row.razorpay_order_id) continue
      const order = await fetchOrder(row.razorpay_order_id)
      if (order.status === "paid") {
        const expectedPaise = Math.round(amountDue(row) * 100)
        if (Number(order.amount) === expectedPaise) {
          const payments = await fetchPayments(row.razorpay_order_id)
          const captured = payments.items?.find((p) => p.status === "captured")
          const paymentId = captured?.id
          if (!paymentId) continue
          const target: PaymentTarget = {
            id: row.id,
            kind: "fee",
            clientId: row.client_id,
            amount: amountDue(row),
            fullAmount: finalAmount(row),
            status: row.status,
            razorpayOrderId: row.razorpay_order_id,
          }
          const success = await markPaid(target, row.razorpay_order_id, paymentId)
          if (success) markedCount++
        }
      }
    } catch (err) {
      console.error(`Error reconciling fee ${row.id}:`, err)
    }
  }
  return markedCount
}

export async function reconcileFeeOrders(feeIds: string[]): Promise<number> {
  if (!feeIds || feeIds.length === 0) return 0
  const supabase = serviceClient()
  const { data, error } = await supabase
    .from("fees")
    .select("id, client_id, amount, amount_paid, status, razorpay_order_id")
    .in("id", feeIds.slice(0, 20))
    .neq("status", "paid")
    .not("razorpay_order_id", "is", null)

  if (error) {
    console.error("Unable to load fees for reconciliation:", error.message)
    return 0
  }
  if (!data || data.length === 0) return 0

  const razorpay = getRazorpayInstance()
  return reconcileFeeRows(
    data as unknown as FeeReconcileRow[],
    async (orderId) => {
      const order = await razorpay.orders.fetch(orderId)
      return { status: order.status, amount: order.amount }
    },
    async (orderId) => {
      const payments = await razorpay.orders.fetchPayments(orderId)
      return { items: payments.items }
    },
    markPaymentTargetPaid
  )
}
