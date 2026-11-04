"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { format } from "date-fns"
import { ArrowLeft, MessageCircle, RefreshCw, Send } from "lucide-react"
import MessageAnyNumberModal from "@/components/coach/MessageAnyNumberModal"
import DeliveryTick from "@/components/coach/DeliveryTick"
import toast from "react-hot-toast"
import { createClient } from "@/lib/supabase/client"
import { useAuth } from "@/hooks/useAuth"

type Row = {
  id: string
  from_phone: string
  client_id: string | null
  msg_type: string
  body: string | null
  received_at: string
  forward_status: "pending" | "sent" | "delivered" | "read" | "failed"
  forward_error: string | null
  read_by_coach_at: string | null
  clientName?: string
}

/** Aman 31 Oct: what he sent with "Message any number", with WhatsApp ticks */
type SentRow = { id: string; phone: string | null; client_id: string | null; body?: string | null; status: string | null; error: string | null; sent_at: string }

const STATUS: Record<Row["forward_status"], { label: string; cls: string }> = {
  pending: { label: "Sending…", cls: "bg-white/10 text-[#9A918A]" },
  sent: { label: "Sent to your WhatsApp", cls: "bg-white/10 text-[#9A918A]" },
  delivered: { label: "Delivered to your WhatsApp ✓✓", cls: "bg-[#25D366]/15 text-[#25D366]" },
  read: { label: "You read it ✓✓", cls: "bg-[#25D366]/15 text-[#25D366]" },
  failed: { label: "Did NOT reach your WhatsApp", cls: "bg-[#FF5A4E]/15 text-[#FF5A4E]" },
}

export default function CoachMessagesPage() {
  const { user } = useAuth()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [onlyFailed, setOnlyFailed] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [isMessageAnyOpen, setIsMessageAnyOpen] = useState(false)
  const [showSent, setShowSent] = useState(false)
  const [sent, setSent] = useState<SentRow[] | null>(null)

  async function load() {
    if (!user?.id) return
    const supabase = createClient()
    // select * so this still loads before the body column exists
    supabase
      .from("reminder_log")
      .select("*")
      .like("reminder_type", "direct_message|%")
      .order("sent_at", { ascending: false })
      .limit(100)
      .then(({ data: d }: { data: unknown[] | null }) => setSent((d ?? []) as SentRow[]))
    const { data, error } = await supabase
      .from("whatsapp_inbound")
      .select("id, from_phone, client_id, msg_type, body, received_at, forward_status, forward_error, read_by_coach_at")
      .order("received_at", { ascending: false })
      .limit(100)
    if (error) {
      toast.error("Could not load messages")
      setRows([])
      return
    }
    const list = (data ?? []) as Row[]
    const ids = Array.from(new Set(list.map((r) => r.client_id).filter(Boolean))) as string[]
    if (ids.length) {
      const { data: cs } = await supabase.from("clients").select("id, profile:profiles!user_id(name)").in("id", ids)
      const names = new Map(
        ((cs ?? []) as unknown as { id: string; profile: { name: string } | { name: string }[] | null }[]).map((c) => [
          c.id,
          (Array.isArray(c.profile) ? c.profile[0]?.name : c.profile?.name) || "",
        ]),
      )
      list.forEach((r) => { if (r.client_id) r.clientName = names.get(r.client_id) || undefined })
    }
    setRows(list)
    // Opening this page counts as reading everything on it.
    if (list.some((r) => !r.read_by_coach_at)) {
      await supabase.from("whatsapp_inbound").update({ read_by_coach_at: new Date().toISOString() }).is("read_by_coach_at", null)
    }
  }

  useEffect(() => { load() }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function retry(id: string) {
    setBusyId(id)
    try {
      const res = await fetch(`/api/coach/messages/${id}/retry`, { method: "POST" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) toast.error(data.error || "Could not send again")
      else if (data.status === "failed") toast.error("Still not delivered. Use the Reply button.")
      else toast.success("Sent to your WhatsApp again")
      await load()
    } finally {
      setBusyId(null)
    }
  }

  const shown = (rows ?? []).filter((r) => !onlyFailed || r.forward_status === "failed")
  const failedCount = (rows ?? []).filter((r) => r.forward_status === "failed").length

  return (
    <main className="min-h-screen bg-[#0E0C0B] text-white overflow-x-hidden"><div className="px-5 pt-8 pb-44 max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/dashboard" aria-label="Back" className="size-11 rounded-full bg-[#171412] flex items-center justify-center shrink-0">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold leading-tight">Messages</h1>
          <p className="text-[#9A918A] text-sm mt-1">Everything clients sent to the business WhatsApp</p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setIsMessageAnyOpen(true)}
        className="w-full min-h-[52px] rounded-[14px] bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
      >
        <Send className="size-4" /> Message any number
      </button>

      <Link href="/messages/chats" className="w-full min-h-[52px] rounded-[14px] bg-[#201C19] text-white font-semibold text-sm flex items-center justify-center gap-2">
        <MessageCircle className="size-4" /> All chats by client (sent + received)
      </Link>

      <div className="-mx-5 px-5 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button type="button" onClick={() => { setOnlyFailed(false); setShowSent(false) }} className={`h-11 px-4 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer ${!onlyFailed && !showSent ? "bg-[#FF6A1A] text-black" : "bg-[#171412] text-[#B8B0A9]"}`}>
          All
        </button>
        <button type="button" onClick={() => { setOnlyFailed(true); setShowSent(false) }} className={`h-11 px-4 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer ${onlyFailed && !showSent ? "bg-[#FF6A1A] text-black" : "bg-[#171412] text-[#B8B0A9]"}`}>
          Not delivered{failedCount ? ` (${failedCount})` : ""}
        </button>
        <button type="button" onClick={() => setShowSent(true)} className={`h-11 px-4 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer ${showSent ? "bg-[#FF6A1A] text-black" : "bg-[#171412] text-[#B8B0A9]"}`}>
          Sent by you
        </button>
      </div>

      {showSent ? (
        sent === null ? (
          <div className="space-y-3">{[0, 1].map((i) => <div key={i} className="animate-pulse rounded-[22px] bg-[#171412] h-24" />)}</div>
        ) : sent.length === 0 ? (
          <p className="text-[#9A918A] text-base py-8">Nothing sent yet. Messages you send with “Message any number” show here.</p>
        ) : (
          sent.map((m) => (
            <div key={m.id} className="rounded-[22px] bg-[#171412] p-4">
              <div className="flex items-start justify-between gap-3">
                {m.client_id ? (
                  <Link href={`/clients/${m.client_id}`} className="text-base font-semibold break-all">+{m.phone}</Link>
                ) : (
                  <p className="text-base font-semibold">+{m.phone}</p>
                )}
                <p className="text-[#9A918A] text-xs shrink-0 tabular-nums">{format(new Date(m.sent_at), "d MMM, h:mm a")}</p>
              </div>
              <p className="text-base mt-2 whitespace-pre-wrap break-words">{m.body || <span className="text-[#9A918A]">(sent before 1 Nov, text not saved)</span>}</p>
              <DeliveryTick status={m.status} error={m.error} className="mt-3" />
            </div>
          ))
        )
      ) : rows === null ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="animate-pulse rounded-[22px] bg-[#171412] h-28" />)}</div>
      ) : shown.length === 0 ? (
        <p className="text-[#9A918A] text-base py-8">{onlyFailed ? "Every message reached you ✅" : "No messages yet."}</p>
      ) : (
        shown.map((r) => {
          const st = STATUS[r.forward_status]
          const unread = !r.read_by_coach_at
          return (
            <div key={r.id} className="rounded-[22px] bg-[#171412] p-4 min-w-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  {r.client_id ? (
                    <Link href={`/clients/${r.client_id}`} className="text-base font-semibold leading-tight block truncate">
                      {unread && <span className="inline-block size-2 rounded-full bg-[#FF6A1A] mr-2 align-middle" aria-label="New" />}{r.clientName || "Client"}
                    </Link>
                  ) : (
                    <p className="text-base font-semibold leading-tight">{unread && <span className="inline-block size-2 rounded-full bg-[#FF6A1A] mr-2 align-middle" aria-label="New" />}Not a client yet</p>
                  )}
                  <p className="text-[#9A918A] text-sm">+{r.from_phone}</p>
                </div>
                <p className="text-[#9A918A] text-xs shrink-0 tabular-nums">{format(new Date(r.received_at), "d MMM, h:mm a")}</p>
              </div>

              <p className="text-base mt-3 whitespace-pre-wrap break-words">
                {r.body || (r.msg_type === "text" ? "(empty)" : `Sent a ${r.msg_type}. Open WhatsApp on the business number to see it.`)}
              </p>

              <p className={`inline-block text-xs font-semibold rounded-full px-3 py-1 mt-3 ${st.cls}`}>{st.label}</p>
              {r.forward_status === "failed" && r.forward_error && (
                <p className="text-[#9A918A] text-xs mt-2 break-words">Why: {r.forward_error}</p>
              )}

              <div className="grid grid-cols-2 gap-2 mt-3">
                <a
                  href={`https://wa.me/${r.from_phone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-12 rounded-[14px] bg-[#25D366] text-black font-bold text-sm flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-5 h-5" /> Reply
                </a>
                {r.forward_status === "failed" ? (
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => retry(r.id)}
                    className="h-12 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="w-5 h-5" /> Send again
                  </button>
                ) : (
                  <span className="h-12 rounded-[14px] bg-white/5 text-[#9A918A] text-sm flex items-center justify-center">Saved ✅</span>
                )}
              </div>
            </div>
          )
        })
      )}
      <MessageAnyNumberModal isOpen={isMessageAnyOpen} onClose={() => setIsMessageAnyOpen(false)} onSent={load} />
    </div></main>
  )
}
