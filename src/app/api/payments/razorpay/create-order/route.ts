import { NextResponse } from "next/server"
import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import { getRazorpayInstance, getRazorpayKeyId } from "@/lib/razorpay"
import { getBillPaymentTarget, getOwnedPaymentTarget, markPaymentTargetPaid, saveFeeOrderId, type PaymentTarget, type PaymentTargetKind } from "@/lib/server/payment-target"

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || "",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) =>
                cookieStore.set(name, value, options)
              )
            } catch {
              // Ignore cookie mutations in server component / api route read
            }
          },
        },
      }
    )

    const body = await req.json()
    const { invoiceId, feeId, packageName, billToken } = body as {
      invoiceId?: string
      feeId?: string
      packageName?: string
      billToken?: string
    }

    let userId = ""
    let target: PaymentTarget | null
    if (billToken) {
      // Bill link opened from WhatsApp without logging in
      target = await getBillPaymentTarget(billToken)
    } else {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      }
      userId = user.id

      if ((invoiceId && feeId) || (!invoiceId && !feeId)) {
        return NextResponse.json({ error: "Choose exactly one invoice or fee to pay" }, { status: 400 })
      }

      const targetKind: PaymentTargetKind = invoiceId ? "invoice" : "fee"
      target = await getOwnedPaymentTarget(user.id, targetKind, invoiceId || feeId || "")
    }
    if (!target) return NextResponse.json({ error: "Payment record not found" }, { status: 404 })
    if (target.status === "paid") return NextResponse.json({ error: "This payment is already complete" }, { status: 409 })

    const razorpay = getRazorpayInstance()

    // If fee already has a razorpay_order_id, verify whether it was already paid
    if (target.kind === "fee" && target.razorpayOrderId) {
      try {
        const existingOrder = await razorpay.orders.fetch(target.razorpayOrderId)
        if (existingOrder.status === "paid") {
          const duePaise = Math.round(target.amount * 100)
          if (Number(existingOrder.amount) === duePaise) {
            const payments = await razorpay.orders.fetchPayments(target.razorpayOrderId)
            const captured = payments.items?.find((p) => p.status === "captured")
            const paymentId = captured?.id
            if (paymentId) {
              await markPaymentTargetPaid(target, target.razorpayOrderId, paymentId)
              return NextResponse.json({ error: "This payment is already complete" }, { status: 409 })
            }
          }
        }
      } catch (err) {
        console.warn("Could not check existing order for fee:", err)
      }
    }

    // Convert amount in INR to paise (1 INR = 100 paise)
    const amountInPaise = Math.round(target.amount * 100)

    const receipt = `rcpt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`

    const orderOptions = {
      amount: amountInPaise,
      currency: "INR",
      receipt,
      notes: {
        userId,
        targetKind: target.kind,
        targetId: target.id,
        packageName: packageName || "",
      },
    }

    const order = await razorpay.orders.create(orderOptions)

    if (target.kind === "fee") {
      await saveFeeOrderId(target.id, order.id)
    }

    return NextResponse.json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: getRazorpayKeyId(),
    })
  } catch (error: unknown) {
    console.error("Razorpay order creation error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create Razorpay order" },
      { status: 500 }
    )
  }
}
