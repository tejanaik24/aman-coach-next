import { NextResponse } from "next/server"
import { createClient as createServerClient } from "@/lib/supabase/server"
import { automationSupabase as admin } from "@/lib/automation"
import { sendCoachPush } from "@/lib/server/coach-push"

/** "Send test alert" on the dashboard: proves phone alerts reach Aman, and says why when they don't. */
export async function POST() {
  const authSupabase = await createServerClient()
  const { data: { user } } = await authSupabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle()
  if (profile?.role !== "coach") return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const result = await sendCoachPush("Test alert", "Phone alerts are working ✅", "/dashboard")
  return NextResponse.json(result)
}
