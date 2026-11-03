"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { format, isToday } from "date-fns"
import { ArrowLeft, Search, Send } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import DeliveryTick from "@/components/coach/DeliveryTick"
import MessageAnyNumberModal from "@/components/coach/MessageAnyNumberModal"

type Msg = { id: string; key: string; clientId: string | null; phone: string; dir: "in" | "out"; text: string; at: string; status?: string | null; error?: string | null }
type Chat = { key: string; clientId: string | null; phone: string; name: string; msgs: Msg[] }

const last10 = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "").slice(-10)

/** Template reminders have no saved text: say what they were */
function outLabel(type: string, body?: string | null) {
  if (body) return body
  const t = type.split("|")[0]
  if (t.startsWith("fee_")) return "💰 Fee reminder (auto)"
  if (/^followup_.*_pre$/.test(t)) return "🔔 Check-in reminder (before due date)"
  if (/^followup_.*_due$/.test(t)) return "🔔 Check-in reminder (due today)"
  if (/^followup_.*_late/.test(t)) return "🔔 Check-in reminder (late)"
  if (t.startsWith("checkin")) return "🔔 Check-in reminder"
  if (t.startsWith("broadcast")) return "📣 Broadcast"
  return "Message (text not saved)"
}

/**
 * Aman 31 Oct: every WhatsApp message on the business number, in and out, one chat per client.
 * In = whatsapp_inbound, out = reminder_log (reminders, broadcasts, "Message any number"); ticks from Meta.
 */
export default function WhatsAppChatsPage() {
  const [chats, setChats] = useState<Chat[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [q, setQ] = useState("")
  const [replyTo, setReplyTo] = useState<string | null>(null)

  async function load() {
    const sb = createClient()
    const [inb, out, cl] = await Promise.all([
      sb.from("whatsapp_inbound").select("id, from_phone, client_id, msg_type, body, received_at").order("received_at", { ascending: false }).limit(1000),
      sb.from("reminder_log").select("*").not("reminder_type", "like", "coach_summary%").not("reminder_type", "like", "coach_alert%").not("phone", "is", null).order("sent_at", { ascending: false }).limit(1000),
      sb.from("clients").select("id, profile:profiles!user_id(name, phone)"),
    ])
    type Prof = { name?: string; phone?: string | null }
    const clients = ((cl.data ?? []) as { id: string; profile: Prof | Prof[] | null }[]).map((c) => {
      const p = Array.isArray(c.profile) ? c.profile[0] : c.profile
      return { id: c.id, name: p?.name || "Client", phone: last10(p?.phone) }
    })
    const byId = new Map(clients.map((c) => [c.id, c]))
    const byPhone = new Map(clients.filter((c) => c.phone).map((c) => [c.phone, c]))
    const keyOf = (clientId: string | null, phone: string) => clientId || byPhone.get(last10(phone))?.id || last10(phone)

    const msgs: Msg[] = [
      ...((inb.data ?? []) as { id: string; from_phone: string; client_id: string | null; msg_type: string; body: string | null; received_at: string }[]).map((r) => ({
        id: "i" + r.id,
        key: keyOf(r.client_id, r.from_phone),
        clientId: r.client_id,
        phone: r.from_phone,
        dir: "in" as const,
        text: r.body || (r.msg_type === "text" ? "(empty)" : `📎 Sent a ${r.msg_type}`),
        at: r.received_at,
      })),
      ...((out.data ?? []) as { id: string; phone: string; client_id: string | null; reminder_type: string; body?: string | null; sent_at: string; status: string | null; error: string | null }[]).map((r) => ({
        id: "o" + r.id,
        key: keyOf(r.client_id, r.phone),
        clientId: r.client_id,
        phone: r.phone,
        dir: "out" as const,
        text: outLabel(r.reminder_type, r.body),
        at: r.sent_at,
        status: r.status,
        error: r.error,
      })),
    ]
    const map = new Map<string, Chat>()
    for (const m of msgs) {
      const c = byId.get(m.key)
      const chat = map.get(m.key) ?? { key: m.key, clientId: c?.id ?? null, phone: m.phone.replace(/\D/g, ""), name: c?.name ?? "+" + m.phone.replace(/\D/g, ""), msgs: [] }
      chat.msgs.push(m)
      map.set(m.key, chat)
    }
    const list = Array.from(map.values())
    list.forEach((c) => c.msgs.sort((a, b) => a.at.localeCompare(b.at)))
    list.sort((a, b) => b.msgs[b.msgs.length - 1].at.localeCompare(a.msgs[a.msgs.length - 1].at))
    setChats(list)
  }

  useEffect(() => {
    load()
    // opened from a client's page: /messages/chats?c=<client id>
    setOpen(new URLSearchParams(window.location.search).get("c"))
  }, [])

  const shown = useMemo(
    () => (chats ?? []).filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q.replace(/\D/g, "") || "~")),
    [chats, q],
  )
  const chat = chats?.find((c) => c.key === open)
  const when = (at: string) => format(new Date(at), isToday(new Date(at)) ? "h:mm a" : "d MMM, h:mm a")

  if (chat)
    return (
      <main className="max-w-[430px] mx-auto min-h-screen flex flex-col">
        <div className="sticky top-0 z-10 bg-bg-primary/95 backdrop-blur px-4 pt-6 pb-3 flex items-center gap-3 border-b border-border-subtle">
          <button type="button" onClick={() => setOpen(null)} aria-label="Back" className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center cursor-pointer">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            {chat.clientId ? (
              <Link href={`/clients/${chat.clientId}`} className="text-lg font-semibold leading-tight block break-words">{chat.name}</Link>
            ) : (
              <p className="text-lg font-semibold leading-tight">{chat.name}</p>
            )}
            <p className="text-text-muted text-xs">+{chat.phone} · {chat.msgs.length} messages</p>
          </div>
        </div>
        <div className="flex-1 px-4 py-4 space-y-2 pb-40">
          {chat.msgs.map((m) => (
            <div key={m.id} className={`flex ${m.dir === "out" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 ${m.dir === "out" ? "bg-accent-orange/15 border border-accent-orange/30 rounded-br-md" : "bg-bg-card border border-border-subtle rounded-bl-md"}`}>
                <p className="text-[15px] whitespace-pre-wrap break-words">{m.text}</p>
                <div className="flex items-center justify-end gap-2 mt-1">
                  <span className="text-[11px] text-text-muted tabular-nums">{when(m.at)}</span>
                  {m.dir === "out" && <DeliveryTick status={m.status} error={m.error} showLabel={m.status === "failed"} />}
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="fixed bottom-24 inset-x-0 px-4 max-w-[430px] mx-auto">
          <button
            type="button"
            onClick={() => setReplyTo(chat.phone)}
            className="w-full h-12 rounded-2xl bg-accent-orange text-black font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-accent-orange/20"
          >
            <Send className="size-4" /> Reply from business number
          </button>
        </div>
        {replyTo && (
          <MessageAnyNumberModal key={replyTo} isOpen initialPhone={replyTo} onClose={() => setReplyTo(null)} onSent={load} />
        )}
      </main>
    )

  return (
    <main className="px-4 pt-6 pb-32 max-w-[430px] mx-auto space-y-4">
      <div className="flex items-center gap-3">
        <Link href="/messages" aria-label="Back" className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="font-heading italic text-3xl leading-none">WhatsApp chats</h1>
          <p className="text-text-muted text-sm mt-1">Every message on the business number, by client</p>
        </div>
      </div>

      <label className="flex items-center gap-2 h-12 rounded-xl bg-bg-card border border-border-subtle px-3">
        <Search className="size-4 text-text-muted shrink-0" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or number" className="flex-1 min-w-0 bg-transparent text-base outline-none" />
      </label>

      {chats === null ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <div key={i} className="animate-pulse rounded-2xl bg-white/10 h-16" />)}</div>
      ) : shown.length === 0 ? (
        <p className="text-text-muted text-base py-8">No messages yet.</p>
      ) : (
        <div className="rounded-2xl border border-border-subtle divide-y divide-border-subtle overflow-hidden">
          {shown.map((c) => {
            const lastMsg = c.msgs[c.msgs.length - 1]
            return (
              <button key={c.key} type="button" onClick={() => setOpen(c.key)} className="w-full text-left px-4 py-3 flex items-start gap-3 cursor-pointer active:bg-white/5">
                <div className="size-11 rounded-full bg-white/5 grid place-items-center shrink-0 font-semibold text-accent-orange">
                  {c.name.replace(/^\+/, "").slice(0, 1).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-semibold break-words">{c.name}</p>
                    <span className="text-[11px] text-text-muted shrink-0 tabular-nums">{when(lastMsg.at)}</span>
                  </div>
                  <p className="text-sm text-text-muted line-clamp-1 break-all">
                    {lastMsg.dir === "out" ? "You: " : ""}
                    {lastMsg.text}
                  </p>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </main>
  )
}
