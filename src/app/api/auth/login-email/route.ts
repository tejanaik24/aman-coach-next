import { NextResponse } from "next/server"
import { createClient as createAdminClient } from "@supabase/supabase-js"
import { isPlaceholderEmail } from "@/lib/phone-login"
import { isRateLimited } from "@/lib/request-guards"

/**
 * Aman 1 Nov: clients got "wrong password" with the right password. Older accounts were made with other
 * login-email formats (91XXXXXXXXXX@..., @phone.akfitness.in), so the number typed maps to the wrong account.
 * Like forgot-password: find the profile by phone, return its real login email. Only phone placeholder
 * emails are ever returned, never a personal email.
 */
export async function POST(request: Request) {
  if (isRateLimited(request, "login-email", 20)) return NextResponse.json({ email: null }, { status: 429 })
  const { identifier } = await request.json().catch(() => ({ identifier: "" }))
  const digits = String(identifier ?? "").replace(/\D/g, "").slice(-10)
  if (digits.length !== 10) return NextResponse.json({ email: null })

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return NextResponse.json({ email: null })
  const admin = createAdminClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })

  const { data: profs } = await admin.from("profiles").select("id").ilike("phone", `%${digits}`).limit(3)
  for (const p of profs ?? []) {
    const { data } = await admin.auth.admin.getUserById(p.id)
    const email = data?.user?.email
    if (email && isPlaceholderEmail(email)) return NextResponse.json({ email })
  }
  return NextResponse.json({ email: null })
}
