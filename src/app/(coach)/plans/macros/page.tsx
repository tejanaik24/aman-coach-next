"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { format } from "date-fns"
import { ArrowLeft } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { MACRO_FIELDS, type PlanDocData } from "@/lib/plan/types"

const SHORT: Record<string, string> = { kcal: "Kcal", protein: "Prot", carbs: "Carb", fats: "Fat", fiber: "Fibre" }

type Row = { id: string; docId: string; clientId: string; client: string; date: string; title: string; m: Record<string, string> }

/**
 * Aman 31 Oct: one page with every client's calories + macros by date (was a Google Doc).
 * Fills itself from each diet plan he sends; to change a number, tap the row and edit that plan's macros.
 */
export default function MacrosTrackerPage() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [client, setClient] = useState("")

  useEffect(() => {
    ;(async () => {
      const sb = createClient()
      const { data } = await sb
        .from("plan_docs")
        .select("id, client_id, sent_at, title, data, client:clients(profile:profiles!user_id(name))")
        .eq("kind", "diet")
        .eq("is_template", false)
        .not("sent_at", "is", null)
        .order("sent_at", { ascending: false })
        .limit(500)
      type Raw = { id: string; client_id: string; sent_at: string; title: string; data: PlanDocData; client: unknown }
      const nameOf = (c: unknown) => {
        const cl = (Array.isArray(c) ? c[0] : c) as { profile?: unknown } | null
        const p = (Array.isArray(cl?.profile) ? cl?.profile[0] : cl?.profile) as { name?: string } | undefined
        return p?.name || "Client"
      }
      setRows(
        ((data ?? []) as Raw[]).flatMap((d) =>
          (d.data?.diet?.plans ?? []).map((p, i) => ({
            id: d.id + ":" + i,
            docId: d.id,
            clientId: d.client_id,
            client: nameOf(d.client),
            date: d.sent_at,
            title: (d.data?.diet?.plans.length ?? 0) > 1 ? p.title : "",
            m: (p.macros ?? {}) as Record<string, string>,
          })),
        ),
      )
    })()
  }, [])

  const clients = useMemo(() => Array.from(new Set((rows ?? []).map((r) => r.client))).sort(), [rows])
  const shown = (rows ?? []).filter((r) => !client || r.client === client)

  return (
    <main className="px-4 pt-6 pb-32 max-w-lg mx-auto space-y-4">
      <div className="flex items-center gap-3">
        <Link href="/plans" aria-label="Back" className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="font-heading italic text-3xl leading-none">Macros tracker</h1>
          <p className="text-text-muted text-sm mt-1">Fills itself every time you send a diet plan</p>
        </div>
      </div>

      <select
        value={client}
        onChange={(e) => setClient(e.target.value)}
        className="w-full h-12 rounded-xl bg-bg-card border border-border-subtle px-3 text-base"
      >
        <option value="">All clients</option>
        {clients.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>

      {rows === null ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="animate-pulse rounded-2xl bg-white/10 h-20" />)}</div>
      ) : shown.length === 0 ? (
        <p className="text-text-muted text-base py-8">No diet plans sent yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border-subtle">
          <table className="w-full text-sm tabular-nums">
            <thead className="bg-white/5 text-text-muted text-xs">
              <tr>
                <th className="text-left p-2.5 font-semibold">Date</th>
                <th className="text-left p-2.5 font-semibold">Client</th>
                {MACRO_FIELDS.map((f) => (
                  <th key={f.k} className="text-right p-2.5 font-semibold whitespace-nowrap">
                    {SHORT[f.k]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-t border-border-subtle">
                  <td className="p-2.5 whitespace-nowrap">{format(new Date(r.date), "d MMM yy")}</td>
                  <td className="p-2.5">
                    <Link href={`/plans/maker/${r.docId}`} className="font-semibold underline-offset-2 hover:underline">
                      {r.client}
                    </Link>
                    {r.title ? <span className="block text-xs text-text-muted">{r.title}</span> : null}
                  </td>
                  {MACRO_FIELDS.map((f) => (
                    <td key={f.k} className="p-2.5 text-right">{r.m[f.k] || <span className="text-text-muted">–</span>}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-text-muted text-xs">Grams, except Kcal. Tap a name to open that plan and fix a number.</p>
    </main>
  )
}
