"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import HomeSheet from "@/components/coach/HomeSheet"
import { format } from "date-fns"
import toast from "react-hot-toast"
import { ArrowLeft, Plus, Trash2 } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { MACRO_FIELDS, type MacroKey, type PlanDocData } from "@/lib/plan/types"

const SHORT: Record<MacroKey, string> = { kcal: "Kcal", protein: "Prot", carbs: "Carb", fats: "Fat", fiber: "Fibre" }

type Vals = Partial<Record<MacroKey, string>>
type Row = {
  id: string
  /** plan = from a sent diet plan, manual = typed by Aman (macro_log) */
  src: "plan" | "manual"
  docId?: string
  planIdx?: number
  clientId: string
  client: string
  date: string
  title: string
  m: Vals
}
type Edit = { row?: Row; clientId: string; date: string; m: Vals }

const nameOf = (c: unknown) => {
  const cl = (Array.isArray(c) ? c[0] : c) as { profile?: unknown } | null
  const p = (Array.isArray(cl?.profile) ? cl?.profile[0] : cl?.profile) as { name?: string } | undefined
  return p?.name || "Client"
}

/**
 * Aman 31 Oct: one page with every client's calories + macros by date (was a Google Doc).
 * Sent diet plans fill it automatically; he can add his own rows and fix any number.
 */
export default function MacrosTrackerPage() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [clients, setClients] = useState<{ id: string; name: string }[]>([])
  const [client, setClient] = useState("")
  const [edit, setEdit] = useState<Edit | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const sb = createClient()
    const [docs, manual, cl] = await Promise.all([
      sb
        .from("plan_docs")
        .select("id, client_id, sent_at, data, client:clients(profile:profiles!user_id(name))")
        .eq("kind", "diet")
        .eq("is_template", false)
        .not("sent_at", "is", null)
        .order("sent_at", { ascending: false })
        .limit(500),
      sb.from("macro_log").select("*, client:clients(profile:profiles!user_id(name))").order("logged_on", { ascending: false }).limit(500),
      sb.from("clients").select("id, profile:profiles!user_id(name)"),
    ])
    type Doc = { id: string; client_id: string; sent_at: string; data: PlanDocData; client: unknown }
    type Man = Vals & { id: string; client_id: string; logged_on: string; note: string | null; client: unknown }
    const planRows: Row[] = ((docs.data ?? []) as Doc[]).flatMap((d) =>
      (d.data?.diet?.plans ?? []).map((p, i) => ({
        id: d.id + ":" + i,
        src: "plan" as const,
        docId: d.id,
        planIdx: i,
        clientId: d.client_id,
        client: nameOf(d.client),
        date: d.sent_at,
        title: (d.data?.diet?.plans.length ?? 0) > 1 ? p.title : "",
        m: p.macros ?? {},
      })),
    )
    // macro_log errors (table not there yet) just mean no typed rows
    const manualRows: Row[] = ((manual.data ?? []) as Man[]).map((r) => ({
      id: r.id,
      src: "manual",
      clientId: r.client_id,
      client: nameOf(r.client),
      date: r.logged_on,
      title: r.note ?? "",
      m: Object.fromEntries(MACRO_FIELDS.map((f) => [f.k, r[f.k] ?? ""])),
    }))
    setRows([...planRows, ...manualRows].sort((a, b) => b.date.localeCompare(a.date)))
    setClients(
      ((cl.data ?? []) as { id: string; profile: unknown }[])
        .map((c) => ({ id: c.id, name: nameOf({ profile: c.profile }) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    )
  }, [])

  useEffect(() => { load() }, [load])

  const names = useMemo(() => Array.from(new Set((rows ?? []).map((r) => r.client))).sort(), [rows])
  const shown = (rows ?? []).filter((r) => !client || r.client === client)

  async function save() {
    if (!edit) return
    const sb = createClient()
    setBusy(true)
    try {
      const m = Object.fromEntries(MACRO_FIELDS.map((f) => [f.k, (edit.m[f.k] ?? "").trim()]))
      if (edit.row?.src === "plan") {
        // Same numbers Aman sees in the plan editor: update that plan's macros
        const { data: doc, error } = await sb.from("plan_docs").select("data").eq("id", edit.row.docId).single()
        if (error || !doc) throw new Error("Could not open that plan")
        const data = doc.data as PlanDocData
        const plan = data.diet?.plans[edit.row.planIdx ?? 0]
        if (!plan) throw new Error("Plan not found")
        plan.macros = { ...plan.macros, ...m }
        const { error: upErr } = await sb.from("plan_docs").update({ data }).eq("id", edit.row.docId)
        if (upErr) throw upErr
      } else {
        if (!edit.clientId) throw new Error("Pick a client")
        const rec = { client_id: edit.clientId, logged_on: edit.date, ...m }
        const { error } = edit.row
          ? await sb.from("macro_log").update(rec).eq("id", edit.row.id)
          : await sb.from("macro_log").insert(rec)
        if (error) throw error
      }
      toast.success("Saved")
      setEdit(null)
      await load()
    } catch (e) {
      toast.error((e as Error).message || "Could not save")
    } finally {
      setBusy(false)
    }
  }

  async function remove(row: Row) {
    if (!confirm(`Delete this row for ${row.client}?`)) return
    const { error } = await createClient().from("macro_log").delete().eq("id", row.id)
    if (error) return toast.error("Could not delete")
    setEdit(null)
    await load()
  }

  const today = format(new Date(), "yyyy-MM-dd")
  const selectedId = clients.find((c) => c.name === client)?.id ?? ""

  return (
    <main className="min-h-screen bg-[#0E0C0B] text-white overflow-x-hidden"><div className="px-5 pt-8 pb-44 max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/plans" aria-label="Back" className="size-11 rounded-full bg-[#171412] flex items-center justify-center shrink-0">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold leading-tight leading-none">Macros tracker</h1>
          <p className="text-[#9A918A] text-sm mt-1">Sent diet plans add themselves. Tap any row to change it.</p>
        </div>
      </div>

      <div className="flex gap-2">
        <select
          value={client}
          onChange={(e) => setClient(e.target.value)}
          className="flex-1 min-w-0 h-12 rounded-[14px] bg-[#171412] text-white px-3 text-base"
        >
          <option value="">All clients</option>
          {names.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setEdit({ clientId: selectedId, date: today, m: {} })}
          className="h-12 px-4 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-sm flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="size-4" /> Add
        </button>
      </div>

      {rows === null ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="animate-pulse rounded-[22px] bg-[#171412] h-20" />)}</div>
      ) : shown.length === 0 ? (
        <p className="text-[#9A918A] text-base py-8">Nothing yet. Send a diet plan or tap Add.</p>
      ) : (
        <div className="overflow-x-auto rounded-[22px] bg-[#171412]">
          <table className="w-full text-sm tabular-nums">
            <thead className="bg-[#201C19] text-[#9A918A] text-xs">
              <tr>
                <th className="text-left p-2.5 font-semibold">Date</th>
                <th className="text-left p-2.5 font-semibold">Client</th>
                {MACRO_FIELDS.map((f) => (
                  <th key={f.k} className="text-right p-2.5 font-semibold whitespace-nowrap">{SHORT[f.k]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setEdit({ row: r, clientId: r.clientId, date: r.date.slice(0, 10), m: { ...r.m } })}
                  className="border-t border-white/5 cursor-pointer active:bg-white/5"
                >
                  <td className="p-2.5 whitespace-nowrap">{format(new Date(r.date), "d MMM yy")}</td>
                  <td className="p-2.5">
                    <span className="font-semibold">{r.client}</span>
                    {r.title ? <span className="block text-xs text-[#9A918A]">{r.title}</span> : null}
                  </td>
                  {MACRO_FIELDS.map((f) => (
                    <td key={f.k} className="p-2.5 text-right">{r.m[f.k] || <span className="text-[#9A918A]">–</span>}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[#9A918A] text-xs">Grams, except Kcal.</p>

      <HomeSheet
        open={!!edit}
        onClose={() => { if (!busy) setEdit(null) }}
        title={edit ? (edit.row ? edit.row.client : "Add a row") : ""}
      >
        {edit && (
          <div className="space-y-4">
            {edit.row?.src === "plan" ? (
              <p className="text-[#9A918A] text-sm">
                From the diet plan sent {format(new Date(edit.row.date), "d MMM yyyy")}. Changes here also change that plan.{" "}
                <Link href={`/plans/maker/${edit.row.docId}`} className="text-[#FF6A1A] underline">Open plan</Link>
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={edit.clientId}
                  onChange={(e) => setEdit({ ...edit, clientId: e.target.value })}
                  aria-label="Client"
                  className="h-12 min-w-0 rounded-[14px] bg-[#201C19] text-white px-3 text-base"
                >
                  <option value="">Pick client…</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <input
                  type="date"
                  value={edit.date}
                  onChange={(e) => setEdit({ ...edit, date: e.target.value })}
                  aria-label="Date"
                  className="h-12 min-w-0 rounded-[14px] bg-[#201C19] text-white px-3 text-base"
                />
              </div>
            )}
            <div className="grid grid-cols-5 gap-2">
              {MACRO_FIELDS.map((f) => (
                <label key={f.k} className="text-xs text-[#9A918A] space-y-1 min-w-0">
                  <span className="block">{SHORT[f.k]}</span>
                  <input
                    inputMode="decimal"
                    value={edit.m[f.k] ?? ""}
                    onChange={(e) => setEdit({ ...edit, m: { ...edit.m, [f.k]: e.target.value } })}
                    className="w-full h-12 rounded-[14px] bg-[#201C19] px-1 text-base text-white text-center tabular-nums"
                  />
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              {edit.row?.src === "manual" && (
                <button type="button" onClick={() => remove(edit.row!)} aria-label="Delete row" className="size-12 grid place-items-center rounded-[14px] bg-[#FF5A4E]/15 text-[#FF5A4E] cursor-pointer">
                  <Trash2 className="size-5" />
                </button>
              )}
              <button type="button" disabled={busy} onClick={save} className="flex-1 h-12 rounded-[14px] bg-[#FF6A1A] text-black font-bold cursor-pointer disabled:opacity-50">
                {busy ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        )}
      </HomeSheet>
    </div></main>
  )
}
