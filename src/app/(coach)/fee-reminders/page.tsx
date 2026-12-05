"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { format } from "date-fns"
import { ArrowLeft, CalendarClock, CheckCircle2, XCircle, Minus, Plus } from "lucide-react"
import toast from "react-hot-toast"
import { STAGE_WORDS } from "@/lib/fee-reminder-schedule"
import type { FeeReminderSettings } from "@/lib/fee-reminder-schedule"
import type { FeeReminderStage } from "@/lib/whatsapp"

type Upcoming = {
  feeId: string
  name: string
  phone: string | null
  amountDue: number
  dueDate: string
  custom: string | null
  next: { stage: FeeReminderStage; date: string } | null
}
type SentRow = { id: string; name: string; stage: string | undefined; status: string; error: string | null; sentAt: string }
type Data = { today: string; live: boolean; settings: FeeReminderSettings; upcoming: Upcoming[]; sentLog: SentRow[] }

const dmy = (iso: string) => format(new Date(iso + "T00:00:00"), "d MMM yyyy")
const stageLabel = (s?: string) => (s && s in STAGE_WORDS ? STAGE_WORDS[s as FeeReminderStage] : "Fee reminder")

function Stepper({ label, hint, value, min, max, onChange }: { label: string; hint: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">{label}</p>
        <p className="text-xs text-[#9A918A]">{hint}</p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          aria-label={`Fewer days: ${label}`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
          className="size-11 rounded-full bg-[#201C19] grid place-items-center disabled:opacity-40 cursor-pointer"
        >
          <Minus className="size-4" />
        </button>
        <span className="w-10 text-center font-heading font-bold text-lg tabular-nums">{value}</span>
        <button
          type="button"
          aria-label={`More days: ${label}`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
          className="size-11 rounded-full bg-[#201C19] grid place-items-center disabled:opacity-40 cursor-pointer"
        >
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  )
}

export default function FeeRemindersPage() {
  const [data, setData] = useState<Data | null>(null)
  const [settings, setSettings] = useState<FeeReminderSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/coach/fee-reminders", { cache: "no-store" })
      if (!res.ok) throw new Error(String(res.status))
      const d = (await res.json()) as Data
      setData(d)
      setSettings(d.settings)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 60000) // stays live while the page is open
    return () => clearInterval(t)
  }, [load])

  async function saveSettings() {
    if (!settings) return
    setSaving(true)
    const res = await fetch("/api/coach/fee-reminders", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    })
    setSaving(false)
    if (res.ok) {
      toast.success("Saved")
      load()
    } else toast.error("Could not save. Try again.")
  }

  async function setCustom(feeId: string, sendOn: string | null) {
    const res = await fetch("/api/coach/fee-reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feeId, sendOn }),
    })
    if (res.ok) {
      toast.success(sendOn ? "Date set" : "Back to normal dates")
      load()
    } else toast.error("Could not save. Try again.")
  }

  const dirty = data && settings && JSON.stringify(data.settings) !== JSON.stringify(settings)

  return (
    <div className="min-h-screen bg-[#0E0C0B] text-white overflow-x-hidden">
      <div className="px-5 pt-8 pb-44 max-w-lg mx-auto space-y-5">
        <div className="space-y-3">
          <Link href="/fees" className="inline-flex items-center gap-1.5 text-sm text-[#9A918A] h-11 -ml-1 px-1">
            <ArrowLeft className="size-4" /> Money
          </Link>
          <h1 className="text-2xl font-semibold leading-tight">Fee reminders</h1>
          <p className="text-sm text-[#B8B0A9]">The automatic fee WhatsApp to clients: who gets it, when, and what already went.</p>
        </div>

        {failed && !data && (
          <div className="bg-[#171412] rounded-[22px] p-5 text-sm text-[#FF5A4E]">
            Could not load. <button type="button" onClick={load} className="underline cursor-pointer">Try again</button>
          </div>
        )}
        {!data && !failed && <div className="bg-[#171412] rounded-[22px] h-24 animate-pulse" />}

        {data && settings && (
          <>
            <div className={`rounded-[22px] p-4 flex items-start gap-3 ${data.live ? "bg-[#3DD68C]/10" : "bg-[#F5B544]/10"}`}>
              {data.live ? <CheckCircle2 className="size-5 text-[#3DD68C] shrink-0 mt-0.5" /> : <XCircle className="size-5 text-[#F5B544] shrink-0 mt-0.5" />}
              <div>
                <p className={`font-semibold ${data.live ? "text-[#3DD68C]" : "text-[#F5B544]"}`}>
                  {data.live ? "Automatic messages are ON" : "Automatic messages are OFF"}
                </p>
                <p className="text-xs text-[#B8B0A9] mt-0.5">
                  {data.live
                    ? "Clients get the fee message on the dates below, around 9 AM."
                    : "Nothing is sent to clients yet. The dates below are what will happen once it is switched on."}
                </p>
              </div>
            </div>

            <section className="bg-[#171412] rounded-[22px] p-4 space-y-4" aria-label="When messages go">
              <h2 className="text-base font-semibold">When should it go?</h2>
              <Stepper label="Days before due date" hint="0 = no message before" value={settings.days_before} min={0} max={14} onChange={(n) => setSettings({ ...settings, days_before: n })} />
              <label className="flex items-center justify-between gap-3 cursor-pointer min-h-11">
                <span className="text-sm font-semibold">Also on the due day</span>
                <input
                  type="checkbox"
                  checked={settings.send_due}
                  onChange={(e) => setSettings({ ...settings, send_due: e.target.checked })}
                  className="size-6 accent-[#FF6A1A]"
                />
              </label>
              <Stepper label="Days after due date" hint="Overdue message goes this many days late" value={settings.days_late} min={1} max={60} onChange={(n) => setSettings({ ...settings, days_late: n })} />
              <button
                type="button"
                disabled={!dirty || saving}
                onClick={saveSettings}
                className="w-full h-12 rounded-[14px] bg-[#FF6A1A] text-black font-bold disabled:opacity-40 cursor-pointer"
              >
                {saving ? "Saving…" : dirty ? "Save dates" : "Saved"}
              </button>
            </section>

            <section className="space-y-2.5" aria-label="Coming up">
              <h2 className="text-base font-semibold">Coming up ({data.upcoming.length})</h2>
              {data.upcoming.length === 0 && <div className="bg-[#171412] rounded-[22px] p-5 text-sm text-[#9A918A]">No open fees right now.</div>}
              {data.upcoming.map((u) => (
                <div key={u.feeId} className="bg-[#171412] rounded-[22px] p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{u.name}</p>
                      <p className="text-xs text-[#9A918A]">Fee due {dmy(u.dueDate)} · ₹{u.amountDue.toLocaleString("en-IN")}</p>
                    </div>
                    <div className="text-right shrink-0">
                      {u.next ? (
                        <>
                          <p className="text-sm font-semibold text-[#FF6A1A]">{u.next.date === data.today ? "Today" : dmy(u.next.date)}</p>
                          <p className="text-xs text-[#9A918A]">{stageLabel(u.next.stage)}</p>
                        </>
                      ) : (
                        <p className="text-xs text-[#9A918A]">All sent</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="flex items-center gap-2 text-xs text-[#9A918A]">
                      <CalendarClock className="size-4 text-[#FF6A1A]" /> Send on
                      <input
                        type="date"
                        min={data.today}
                        value={u.custom ?? ""}
                        onChange={(e) => e.target.value && setCustom(u.feeId, e.target.value)}
                        className="h-11 rounded-[12px] bg-[#201C19] px-3 text-white text-sm outline-none focus:ring-1 focus:ring-[#FF6A1A]"
                      />
                    </label>
                    {u.custom && (
                      <button type="button" onClick={() => setCustom(u.feeId, null)} className="h-11 px-3 text-xs text-[#9A918A] underline cursor-pointer">
                        Use normal dates
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </section>

            <section className="space-y-2.5" aria-label="Already sent">
              <h2 className="text-base font-semibold">Already sent</h2>
              {data.sentLog.length === 0 && <div className="bg-[#171412] rounded-[22px] p-5 text-sm text-[#9A918A]">No fee messages sent yet.</div>}
              {data.sentLog.map((l) => (
                <div key={l.id} className="bg-[#171412] rounded-[22px] p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{l.name}</p>
                    <p className="text-xs text-[#9A918A]">{stageLabel(l.stage)} · {format(new Date(l.sentAt), "d MMM, h:mm a")}</p>
                    {l.status === "failed" && l.error && <p className="text-xs text-[#FF5A4E] mt-1">{l.error}</p>}
                  </div>
                  <span className={`text-xs font-semibold shrink-0 ${l.status === "failed" ? "text-[#FF5A4E]" : "text-[#3DD68C]"}`}>
                    {l.status === "failed" ? "Failed" : "Sent"}
                  </span>
                </div>
              ))}
            </section>
          </>
        )}
      </div>
    </div>
  )
}
