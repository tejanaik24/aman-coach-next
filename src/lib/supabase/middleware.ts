import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

/**
 * Aman 1 Nov freeze: 2 of 16 page changes waited 10-18 s on the server while the phone's own database calls
 * stayed fast (a dead idle connection to the VPS). Give each auth/profile call 2 s (normal: under 0.4 s), then retry once on a new one.
 */
export async function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(input, { ...init, signal: AbortSignal.timeout(2000) })
    } catch (err) {
      if (attempt >= 1 || (init?.method && init.method !== "GET" && !String(input).includes("/auth/v1/"))) throw err
    }
  }
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchWithTimeout },
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  // Database unreachable (not "logged out"): don't throw the user to /login, the page itself is still protected
  const authDown = !user && !!error && error.name === "AuthRetryableFetchError"

  return { supabaseResponse, user, supabase, authDown }
}
