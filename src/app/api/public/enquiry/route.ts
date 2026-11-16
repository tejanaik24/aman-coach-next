import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { sendEnquiryAlertEmail } from "@/lib/email"
import { sendEnquiryAlert } from "@/lib/whatsapp"
import { withRetry } from "@/lib/db-retry"
import { isRateLimited } from "@/lib/request-guards"
import {
  isHoneypotFilled,
  isFakePhone,
  isFakeEmail,
  isPromoText,
  FAKE_PHONE_MESSAGE,
  FAKE_EMAIL_MESSAGE,
  PROMO_TEXT_MESSAGE,
} from "@/lib/spam-guard"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "",
  process.env.SUPABASE_SERVICE_ROLE_KEY || ""
)

export async function POST(request: Request) {
  try {
    if (isRateLimited(request, "enquiry")) {
      return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 })
    }
    const body = await request.json()
    if (body.clientId || body.client_id || body.userId || body.user_id) {
      return NextResponse.json(
        { error: "Public form submissions cannot specify a clientId or userId" },
        { status: 403 }
      )
    }

    // Hidden honeypot check: if filled, return 200 immediately, do not save or alert.
    if (isHoneypotFilled(body)) {
      return NextResponse.json({ ok: true, success: true }, { status: 200 })
    }

    const name = String(body.name || "").trim()
    const countryCode = String(body.countryCode || "+91").trim()
    const phone = String(body.phone || "").trim()
    const email = String(body.email || "").trim()
    const interest = String(body.interest || "").trim()
    const heardFrom = String(body.heardFrom || "").trim()

    if (!name || !phone) {
      return NextResponse.json({ error: "Name and mobile number are required" }, { status: 400 })
    }

    if (isFakePhone(phone, countryCode)) {
      return NextResponse.json({ error: FAKE_PHONE_MESSAGE }, { status: 400 })
    }

    if (email && isFakeEmail(email)) {
      return NextResponse.json({ error: FAKE_EMAIL_MESSAGE }, { status: 400 })
    }

    if (isPromoText(interest) || isPromoText(String(body.message || ""))) {
      return NextResponse.json({ error: PROMO_TEXT_MESSAGE }, { status: 400 })
    }

    const { error: insertError } = await withRetry(() =>
      supabase.from("form_submissions").insert({
        user_id: null,
        client_id: null,
        form_type: "enquiry",
        form_data: { name, countryCode, phone, email, interest, heardFrom },
        status: "submitted",
        submitted_at: new Date().toISOString(),
      })
    )

    if (insertError) {
      console.error("Enquiry insert error:", insertError.message)
      return NextResponse.json({ error: "Failed to save enquiry" }, { status: 500 })
    }

    const coachPhone = process.env.AMAN_WHATSAPP || process.env.COACH_WHATSAPP_NUMBER
    const coachTarget = { coachPhone: coachPhone || null }
    const { isCoachNotificationsEnabled } = await import("@/lib/automation-delivery")
    if (await isCoachNotificationsEnabled(coachTarget)) {
      const tasks: Promise<unknown>[] = [
        sendEnquiryAlertEmail(name, `${countryCode}${phone}`, email, interest, coachTarget).catch((e) => {
          console.error("Enquiry email alert error:", e)
          return { success: false, error: e }
        }),
      ]

      if (coachPhone) {
        tasks.push(
          sendEnquiryAlert(coachPhone, name, `${countryCode}${phone}`, interest, coachTarget).catch((e) => {
            console.error("Enquiry WhatsApp alert error:", e)
            return { success: false, error: e }
          })
        )
      }

      const results = await Promise.allSettled(tasks)
      results.forEach((res, idx) => {
        if (res.status === "rejected") {
          console.error(`Enquiry notification task ${idx} failed:`, res.reason)
        }
      })
    }

    return NextResponse.json({ success: true, message: "Enquiry submitted" })
  } catch (err: unknown) {
    console.error("Enquiry API error:", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal server error" },
      { status: 500 }
    )
  }
}
