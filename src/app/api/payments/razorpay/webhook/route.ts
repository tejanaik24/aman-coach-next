import { NextResponse } from "next/server"
import { getRazorpayInstance, verifyWebhookSignature } from "@/lib/razorpay"
import { getPaymentTarget, markPaymentTargetPaid, type PaymentTargetKind } from "@/lib/server/payment-target"

export async function POST(req: Request) {
  try {
    const rawBody = await req.text()
    const signature = req.headers.get("x-razorpay-signature") || ""

    if (!signature) {
      return NextResponse.json({ error: "Missing signature header" }, { status: 400 })
    }

    const isValid = verifyWebhookSignature(rawBody, signature)
    if (!isValid) {
      console.warn("Invalid Razorpay webhook signature")
      return NextResponse.json({ error: "Invalid signature" }, { status: 400 })
    }

    const event = JSON.parse(rawBody) as {
      event?: string
      payload?: { payment?: { entity?: PaymentEntity }; order?: { entity?: PaymentEntity } }
    }
    const eventType = event.event

    if (eventType === "payment.captured" || eventType === "order.paid") {
      const paymentEntity = event.payload?.payment?.entity
      const orderEntity = event.payload?.order?.entity
      const orderId = paymentEntity?.order_id || orderEntity?.id
      let paymentId = paymentEntity?.id

      if (orderId) {
        const razorpay = getRazorpayInstance()
        const order = await razorpay.orders.fetch(orderId)
        const targetKind = order.notes?.targetKind as string | undefined
        const targetId = order.notes?.targetId as string | undefined

        if ((targetKind === "invoice" || targetKind === "fee") && targetId) {
          const target = await getPaymentTarget(targetKind as PaymentTargetKind, targetId)
          if (!target) return NextResponse.json({ error: "Payment record not found" }, { status: 404 })

          const targetPaise = Math.round(target.amount * 100)
          const paidAmount = Number(paymentEntity?.amount ?? order.amount)
          if (paidAmount !== targetPaise) {
            return NextResponse.json({ error: "Payment amount does not match the amount due" }, { status: 400 })
          }

          if (!paymentId) {
            const payments = await razorpay.orders.fetchPayments(orderId)
            const captured = payments.items?.find((p) => p.status === "captured")
            paymentId = captured?.id
          }

          if (paymentId) await markPaymentTargetPaid(target, orderId, paymentId)
        }
      }
    }

    return NextResponse.json({ received: true })
  } catch (error: unknown) {
    console.error("Razorpay webhook error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Webhook processing failed" },
      { status: 500 }
    )
  }
}

type PaymentEntity = {
  id?: string
  order_id?: string
  amount?: number
  notes?: { targetKind?: string; targetId?: string }
}
