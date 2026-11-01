import { NextResponse } from "next/server"
import { createClient as createAdminClient } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"
import { isRateLimited } from "@/lib/request-guards"

/**
 * Aman 1 Nov: clients typed their mobile + right password and got "wrong password". 25 of 26 accounts
 * sign in with a real email, not the phone placeholder, so the number mapped to no account.
 * Server finds the account by profile phone and signs in here (session cookies set on this response),
 * so the account's email is never sent to the browser.
 */
export async function POST(request: Request) {
  if (isRateLimited(request, "phone-login", 10)) {
    return NextResponse.json({ error: "Too many tries. Wait 15 minutes or use Forgot password." }, { status: 429 })
  }
  const { identifier, password } = await request.json().catch(() => ({}))
  const digits = String(identifier ?? "").replace(/\D/g, "").slice(-10)
  if (digits.length !== 10 || !password) return NextResponse.json({ ok: false })

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return NextResponse.json({ ok: false })
  const admin = createAdminClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })

  const { data: profs } = await admin.from("profiles").select("id").ilike("phone", `%${digits}`).limit(3)
  const supabase = await createClient()
  for (const p of profs ?? []) {
    const { data } = await admin.auth.admin.getUserById(p.id)
    const email = data?.user?.email
    if (!email) continue
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (!error) return NextResponse.json({ ok: true })
  }
  return NextResponse.json({ ok: false })
}
