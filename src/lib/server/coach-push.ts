import webpush from "web-push"
import { createClient } from "@supabase/supabase-js"
import { resilientFetch } from "@/lib/resilient-fetch"

export type CoachPushResult = {
  phones: number
  delivered: number
  removed: number // dead phone registrations deleted (phone re-registers when Aman opens the dashboard)
  errors: string[]
}

/**
 * Phone alert to the coach (Aman). Coach phones are push_subscriptions rows with client_id NULL,
 * added from the "Alerts on this phone" card on the dashboard. Never throws: an alert must not break a form submit.
 * Every outcome is logged (3 Nov: dead phones were deleted silently, so missed alerts left no trace).
 */
export async function sendCoachPush(title: string, body: string, url = "/dashboard"): Promise<CoachPushResult> {
  const out: CoachPushResult = { phones: 0, delivered: 0, removed: 0, errors: [] }
  try {
    const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
    const priv = process.env.VAPID_PRIVATE_KEY
    if (!pub || !priv) {
      out.errors.push("push keys missing on server")
      console.error("Coach push: VAPID keys missing")
      return out
    }
    webpush.setVapidDetails(process.env.VAPID_EMAIL || "mailto:coach@akfitness.in", pub, priv)

    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || "", process.env.SUPABASE_SERVICE_ROLE_KEY || "", {
      global: { fetch: resilientFetch },
    })
    const { data: rows, error } = await sb.from("push_subscriptions").select("id, subscription").is("client_id", null)
    if (error) {
      out.errors.push("could not read phones: " + error.message)
      console.error("Coach push: read failed:", error.message)
      return out
    }
    out.phones = rows?.length ?? 0
    if (!out.phones) {
      out.errors.push("no phone registered")
      console.warn(`Coach push "${title}": no coach phone registered`)
      return out
    }
    await Promise.all(
      (rows ?? []).map(async (r) => {
        const host = safeHost((r.subscription as { endpoint?: string })?.endpoint)
        try {
          // high urgency + 1 day TTL: Android may otherwise hold it while the phone dozes
          const res = await webpush.sendNotification(
            r.subscription as webpush.PushSubscription,
            JSON.stringify({ title, body, url }),
            { TTL: 86400, urgency: "high" },
          )
          out.delivered++
          console.log(`Coach push "${title}" -> ${host} ${res.statusCode}`)
        } catch (err) {
          const e = err as { statusCode?: number; body?: string; message?: string }
          const why = `${e.statusCode ?? "?"} ${String(e.body || e.message || "").slice(0, 200)}`
          // 403 = old VAPID key, 404/410 = phone dropped it. Phone re-registers next time the dashboard opens.
          if (e.statusCode === 403 || e.statusCode === 404 || e.statusCode === 410) {
            await sb.from("push_subscriptions").delete().eq("id", r.id)
            out.removed++
            console.warn(`Coach push "${title}" -> ${host} dead (${why}), registration removed`)
          } else {
            console.error(`Coach push "${title}" -> ${host} failed: ${why}`)
          }
          out.errors.push(why)
        }
      }),
    )
  } catch (err) {
    out.errors.push(err instanceof Error ? err.message : String(err))
    console.error("Coach push error:", err)
  }
  return out
}

function safeHost(endpoint?: string) {
  try {
    return endpoint ? new URL(endpoint).hostname : "?"
  } catch {
    return "?"
  }
}
