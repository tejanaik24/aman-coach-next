import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { withRetry } from "@/lib/db-retry"
import { isRateLimited } from "@/lib/request-guards"
import { sendCoachFormAlert } from "@/lib/whatsapp"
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
    if (isRateLimited(request, "questionnaire")) {
      return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 })
    }
    const body = await request.json()
    if (body.clientId || body.client_id || body.userId || body.user_id) {
      return NextResponse.json(
        { error: "Public form submissions cannot specify a clientId or userId" },
        { status: 403 }
      )
    }

    if (isHoneypotFilled(body)) {
      return NextResponse.json({ ok: true, success: true }, { status: 200 })
    }

    const formType = body.formType === undefined ? "standard_joining" : body.formType
    if (formType !== "standard_joining" && formType !== "antenatal_joining") {
      return NextResponse.json({ error: "Unknown form type" }, { status: 400 })
    }
    const name = String(body.name || "").trim()
    const tel = String(body.tel || body.q4_phone || body.q3_phone || "").trim()
    const email = String(body.email || body.q2_email || "").trim()

    if (!name || !tel) {
      return NextResponse.json({ error: "Name and phone are required" }, { status: 400 })
    }

    if (isFakePhone(tel)) {
      return NextResponse.json({ error: FAKE_PHONE_MESSAGE }, { status: 400 })
    }

    if (email && isFakeEmail(email)) {
      return NextResponse.json({ error: FAKE_EMAIL_MESSAGE }, { status: 400 })
    }

    const textToScan = [
      body.q8_goal,
      body.q48_additional_notes,
      body.additional_notes,
      body.message,
    ]
      .filter((v): v is string => typeof v === "string" && !!v)
      .join(" ")

    if (isPromoText(textToScan)) {
      return NextResponse.json({ error: PROMO_TEXT_MESSAGE }, { status: 400 })
    }

    let insertedQuestId: string | null = null
    const { data: insertedQuest, error: insertError } = await withRetry(() =>
      supabase.from("form_submissions").insert({
        user_id: null,
        client_id: null,
        form_type: formType,
        form_data: { name, tel, ...body, measure_unit: "in" },
        status: "submitted",
        submitted_at: new Date().toISOString(),
      }).select("id").maybeSingle()
    )

    if (insertError) {
      console.error("Public questionnaire insert error:", insertError.message)
      return NextResponse.json({ error: "Failed to save questionnaire" }, { status: 500 })
    }
    if (insertedQuest?.id) insertedQuestId = insertedQuest.id

    const coachPhoneRaw = process.env.AMAN_WHATSAPP || process.env.COACH_WHATSAPP_NUMBER
    if (coachPhoneRaw) {
      try {
        const coachTarget = { coachPhone: coachPhoneRaw }
        const { isCoachNotificationsEnabled } = await import("@/lib/automation-delivery")
        if (await isCoachNotificationsEnabled(coachTarget)) {
          const coachPhone = coachPhoneRaw.replace(/\D/g, "")
          const alertRes = await sendCoachFormAlert(coachPhone, formType, name, coachTarget)
          if (alertRes?.success && !alertRes?.dryRun && insertedQuestId) {
            await withRetry(() =>
              supabase
                .from("form_submissions")
                .update({ coach_alert_sent_at: new Date().toISOString() })
                .eq("id", insertedQuestId)
            )
          }
        }
      } catch (alertErr) {
        console.error("Coach questionnaire alert error:", alertErr)
      }
    }

    return NextResponse.json({ success: true, message: "Questionnaire submitted and queued for coach review" })
  } catch (err: unknown) {
    console.error("Public questionnaire API error:", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal server error" },
      { status: 500 }
    )
  }
}
