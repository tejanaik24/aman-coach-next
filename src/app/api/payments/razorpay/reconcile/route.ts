import { NextResponse } from "next/server"
import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import { createClient } from "@supabase/supabase-js"
import { reconcileFeeOrders } from "@/lib/server/payment-target"

export const dynamic = "force-dynamic"

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Supabase service credentials are not configured")
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

export async function POST(req: Request) {
  try {
    let body: { billToken?: string } = {}
    try {
      body = await req.json()
    } catch {
      // Body may be empty
    }

    const supabaseAdmin = serviceClient()

    // Public bill link scenario: token -> that one fee only
    if (body.billToken && typeof body.billToken === "string" && body.billToken.length >= 8) {
      const { data: fee } = await supabaseAdmin
        .from("fees")
        .select("id")
        .eq("token", body.billToken)
        .neq("status", "paid")
        .not("razorpay_order_id", "is", null)
        .maybeSingle()

      if (!fee) return NextResponse.json({ marked: 0 })
      const marked = await reconcileFeeOrders([fee.id])
      return NextResponse.json({ marked })
    }

    // Logged in user scenario:
    const cookieStore = await cookies()
    const supabaseUser = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || "",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll() {},
        },
      }
    )

    const {
      data: { user },
    } = await supabaseUser.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    // Client user -> only fees of their own client row (clients.user_id = user.id)
    // Coach user -> fees of clients where clients.coach_id = user.id
    const { data: clientRows, error: clientErr } = await supabaseAdmin
      .from("clients")
      .select("id")
      .or(`user_id.eq.${user.id},coach_id.eq.${user.id}`)

    if (clientErr) throw clientErr
    const clientIds = (clientRows || []).map((c) => c.id)
    if (clientIds.length === 0) return NextResponse.json({ marked: 0 })

    const { data: feesToReconcile, error: feeErr } = await supabaseAdmin
      .from("fees")
      .select("id")
      .in("client_id", clientIds)
      .neq("status", "paid")
      .not("razorpay_order_id", "is", null)
      .limit(20)

    if (feeErr) throw feeErr
    const feeIds = (feesToReconcile || []).map((f) => f.id)
    if (feeIds.length === 0) return NextResponse.json({ marked: 0 })

    const marked = await reconcileFeeOrders(feeIds)
    return NextResponse.json({ marked })
  } catch (error: unknown) {
    console.error("Reconcile error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to reconcile fees" },
      { status: 500 }
    )
  }
}
