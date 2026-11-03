// Runs once when the server starts. ~50 routes make their own database clients; they all share global fetch,
// so database calls get the stuck-connection retry here in one place (Aman's freeze, 3 Nov; see lib/resilient-fetch).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  const host = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!host) return
  const { makeResilientFetch } = await import("@/lib/resilient-fetch")
  const base = globalThis.fetch
  const db = makeResilientFetch(base)
  globalThis.fetch = ((input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    return url.startsWith(host) ? db(input, init) : base(input, init)
  }) as typeof fetch
}
