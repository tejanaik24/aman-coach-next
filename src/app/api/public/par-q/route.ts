import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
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
    if (isRateLimited(request, "par-q")) {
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

    const name = String(body.name || "").trim()
    const tel = String(body.tel || "").trim()
    const email = String(body.email || "").trim()
    const comment = String(body.comment || "").trim()

    if (!name || !tel) {
      return NextResponse.json({ error: "Name and phone are required" }, { status: 400 })
    }

    if (isFakePhone(tel)) {
      return NextResponse.json({ error: FAKE_PHONE_MESSAGE }, { status: 400 })
    }

    if (email && isFakeEmail(email)) {
      return NextResponse.json({ error: FAKE_EMAIL_MESSAGE }, { status: 400 })
    }

    if (isPromoText(comment)) {
      return NextResponse.json({ error: PROMO_TEXT_MESSAGE }, { status: 400 })
    }

    const { error: insertError } = await withRetry(() =>
      supabase.from("form_submissions").insert({
        user_id: null,
        client_id: null,
        form_type: "par_q",
        form_data: body,
        status: "submitted",
        submitted_at: new Date().toISOString(),
      })
    )

    if (insertError) {
      console.error("PAR-Q insert error:", insertError.message)
      return NextResponse.json({ error: "Failed to save PAR-Q" }, { status: 500 })
    }

    return NextResponse.json({ success: true, message: "PAR-Q submitted and queued for coach review" })
  } catch (err: unknown) {
    console.error("PAR-Q API error:", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal server error" },
      { status: 500 }
    )
  }
}
