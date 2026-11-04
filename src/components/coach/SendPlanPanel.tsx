"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import toast from "react-hot-toast"
import { Dumbbell, Salad, FileText, MessageCircle, Upload, Bookmark, Trash2, RefreshCw, Pencil, Users } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { waLink } from "@/lib/quick-manage"
import { openUrl } from "@/lib/utils"
import { uploadPlanFile, schedulePlanUpdateReminder } from "@/lib/plan/send"
import StartPlan from "@/components/plan/StartPlan"
import GiveToClientsModal from "@/components/coach/GiveToClientsModal"

type Kind = "workout" | "diet" | "cycle" | "other"

interface Doc {
  id: string
  kind: Kind
  title: string
  note: string | null
  file_path: string
  is_template: boolean
  created_at: string
}

interface Props {
  clientId: string
  clientName: string
  phone: string | null | undefined
  showCycle?: boolean // contest-prep clients get a third PDF: the cycle
}

const MAX_BYTES = 15 * 1024 * 1024
const KIND_LABEL: Record<Kind, string> = {
  workout: "Workout plan",
  diet: "Diet plan",
  cycle: "Cycle plan",
  other: "Other PDF",
}
import { inWeeks, ReminderPicker } from "./ReminderPicker"
export { inWeeks, ReminderPicker }

export default function SendPlanPanel({ clientId, clientName, phone, showCycle = false }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [pickKind, setPickKind] = useState<Kind>("workout")
  const [docs, setDocs] = useState<Doc[]>([])
  const [templates, setTemplates] = useState<Doc[]>([])
  const [pending, setPending] = useState<{ file: File; kind: Kind } | null>(null)
  const [title, setTitle] = useState("")
  const [note, setNote] = useState("")
  const [saveTemplate, setSaveTemplate] = useState(false)
  const [reminderDate, setReminderDate] = useState(() => inWeeks(4))
  const [busy, setBusy] = useState(false)
  const [templateKind, setTemplateKind] = useState<Kind | null>(null)
  const [selectedTemplate, setSelectedTemplate] = useState<Doc | null>(null)
  const [giveTarget, setGiveTarget] = useState<Doc | null>(null)
  const [editable, setEditable] = useState<Record<string, string>>({}) // client_documents.id -> plan_docs.id
  const router = useRouter()

  const load = useCallback(async () => {
    const supabase = createClient()
    const [d, t] = await Promise.all([
      supabase.from("client_documents").select("id, kind, title, note, file_path, is_template, created_at").eq("client_id", clientId).order("created_at", { ascending: false }),
      supabase.from("client_documents").select("id, kind, title, note, file_path, is_template, created_at").eq("is_template", true).order("created_at", { ascending: false }),
    ])
    const list = (d.data ?? []) as Doc[]
    setDocs(list)
    setTemplates((t.data ?? []) as Doc[])
    // Plans made in the app keep their data in plan_docs, so Aman can reopen and edit them
    const ids = list.map((x) => x.id)
    if (ids.length) {
      const { data: pd } = await supabase.from("plan_docs").select("id, document_id").in("document_id", ids)
      setEditable(Object.fromEntries(((pd ?? []) as { id: string; document_id: string }[]).map((p) => [p.document_id, p.id])))
    } else {
      setEditable({})
    }
  }, [clientId])

  useEffect(() => { load() }, [load])

  // Escape closes the two sheets (same as tapping the dark backdrop)
  useEffect(() => {
    if (!pending && !templateKind) return
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || busy) return
      setPending(null)
      setTemplateKind(null)
      setSelectedTemplate(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [pending, templateKind, busy])

  function choose(kind: Kind) {
    setPickKind(kind)
    fileRef.current?.click()
  }

  function onFile(file: File | undefined) {
    if (!file) return
    if (file.size > MAX_BYTES) { toast.error("File is too big (max 15 MB)"); return }
    setPending({ file, kind: pickKind })
    setTitle(file.name.replace(/\.[^.]+$/, ""))
    setNote("")
    setSaveTemplate(false)
    setReminderDate(pickKind === "cycle" ? "" : inWeeks(4))
    if (fileRef.current) fileRef.current.value = ""
  }

  async function upload() {
    if (!pending) return
    setBusy(true)
    try {
      const path = await uploadPlanFile(pending.file, pending.file.name)
      const supabase = createClient()

      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error("Not signed in")
      const base = { coach_id: user.id, kind: pending.kind, title: title.trim() || KIND_LABEL[pending.kind], file_path: path, note: note.trim() || null }
      const rows = [{ ...base, client_id: clientId, is_template: false }]
      if (saveTemplate && pending.kind !== "cycle") rows.push({ ...base, client_id: null as unknown as string, is_template: true })
      const ins = await supabase.from("client_documents").insert(rows)
      if (ins.error) throw ins.error

      await schedulePlanUpdateReminder(user.id, clientId, pending.kind, reminderDate)

      toast.success("Saved. Now tap WhatsApp to tell the client.")
      setPending(null)
      load()
    } catch (e) {
      const m = typeof e === "object" && e !== null && "message" in e ? String((e as { message: unknown }).message) : ""
      toast.error(m.includes("client_documents_kind_check") ? "This PDF kind is not allowed by database check." : m || "Upload failed. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function applyTemplate(t: Doc, dueDate: string) {
    setBusy(true)
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error("Not signed in")
      const { error } = await supabase.from("client_documents").insert({
        coach_id: user.id, client_id: clientId, kind: t.kind, title: t.title, file_path: t.file_path, note: t.note, is_template: false,
      })
      if (error) throw error

      await schedulePlanUpdateReminder(user.id, clientId, t.kind, dueDate)

      toast.success(`${t.title} added for ${clientName.trim()}`)
      setSelectedTemplate(null)
      setTemplateKind(null)
      load()
    } catch {
      toast.error("Could not add. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function open(id: string) {
    const res = await fetch(`/api/documents/${id}/url`)
    const data = await res.json()
    if (!res.ok) { toast.error("Could not open the file"); return }
    openUrl(data.url)
  }

  async function renameDoc(d: Doc) {
    const next = window.prompt("Heading for this document", d.title)
    if (next === null) return
    const newTitle = next.trim()
    if (!newTitle) { toast.error("Please enter a heading"); return }
    const supabase = createClient()
    const { error } = await supabase.from("client_documents").update({ title: newTitle }).eq("id", d.id)
    if (error) { toast.error("Could not update heading. Try again."); return }
    setDocs((ds) => ds.map((x) => (x.id === d.id ? { ...x, title: newTitle } : x)))
    toast.success("Heading updated")
  }

  // Removes the plan from this client only. The file stays: saved templates can share it.
  async function remove(d: Doc) {
    if (!window.confirm(`Delete "${d.title}" for ${clientName.trim()}? They will no longer see it in the app.`)) return
    const supabase = createClient()
    const { error } = await supabase.from("client_documents").delete().eq("id", d.id)
    if (error) { toast.error("Could not delete. Try again."); return }
    setDocs((ds) => ds.filter((x) => x.id !== d.id))
    toast.success("Document deleted")
  }

  const first = clientName.trim()
  const msg = (d: Doc) => {
    const base = typeof window !== "undefined" ? window.location.origin : ""
    if (d.kind === "other") {
      return `Hi ${first}, "${d.title}" is ready 💪 Open it in your app: ${base}/workout`
    }
    return `Hi ${first}, your ${d.kind} plan "${d.title}" is ready 💪 Open it in your app: ${base}/${d.kind === "diet" ? "diet" : "workout"}`
  }

  return (
    <div className="space-y-4">
      <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />

      <StartPlan clientId={clientId} />
      <p className="text-[#9A918A] text-sm pt-1">Or send a PDF you already have:</p>

      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => choose("workout")} className="min-h-[56px] rounded-[16px] bg-[#171412] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer px-2 text-center">
          <Dumbbell className="size-5" /> Upload workout PDF
        </button>
        <button type="button" onClick={() => choose("diet")} className="min-h-[56px] rounded-[16px] bg-[#171412] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer px-2 text-center">
          <Salad className="size-5" /> Upload diet PDF
        </button>
        {showCycle && (
          <button type="button" onClick={() => choose("cycle")} className="col-span-2 min-h-[56px] rounded-[16px] bg-[#171412] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer">
            <RefreshCw className="size-5 text-[#FF6A1A]" /> Send cycle PDF
          </button>
        )}
        <button
          type="button"
          onClick={() => choose("other")}
          className="col-span-2 min-h-[56px] rounded-[16px] bg-[#171412] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer hover:bg-white/10"
        >
          <FileText className="size-5 text-[#F5B544]" /> Attach other PDF
        </button>
      </div>
      <p className="text-[#9A918A] text-sm">Pick a PDF (or a photo of the plan or guide) from your phone.</p>

      {templates.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          {(["workout", "diet"] as Kind[]).map((k) => (
            <button key={k} type="button" onClick={() => setTemplateKind(k)} className="min-h-12 rounded-[16px] bg-[#171412] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer">
              <Bookmark className="size-4" /> Saved {k} plans
            </button>
          ))}
        </div>
      )}

      {/* Plans already sent to this client */}
      <div className="space-y-3">
        {docs.length === 0 ? (
          <p className="text-[#9A918A] text-base">No plans or documents sent yet.</p>
        ) : (
          docs.map((d) => {
            const wa = waLink(phone ?? null, msg(d))
            return (
              <div key={d.id} className="rounded-[22px] bg-[#171412] p-4">
                <div className="flex items-start gap-3">
                  <FileText className="size-6 text-[#FF6A1A] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold leading-tight text-white break-words">{d.title}</p>
                    <p className="text-[#9A918A] text-sm mt-0.5">{KIND_LABEL[d.kind]} · {format(new Date(d.created_at), "d MMM yyyy")}</p>
                    {d.note && <p className="text-[#B8B0A9] text-sm mt-1 whitespace-pre-line line-clamp-3">{d.note}</p>}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-3">
                  {wa ? (
                    <a href={wa} target="_blank" rel="noopener noreferrer" className="h-12 rounded-[14px] bg-[#25D366] text-black font-bold text-sm flex items-center justify-center gap-2">
                      <MessageCircle className="size-5" /> WhatsApp
                    </a>
                  ) : (
                    <span className="h-12 rounded-[14px] bg-white/5 text-[#9A918A] text-sm flex items-center justify-center">No number</span>
                  )}
                  <button type="button" onClick={() => open(d.id)} className="h-12 rounded-[14px] bg-[#201C19] text-white font-bold text-sm cursor-pointer">Open</button>
                </div>
                {editable[d.id] && (
                  <button
                    type="button"
                    onClick={() => router.push(`/plans/maker/${editable[d.id]}`)}
                    className="w-full h-12 mt-2 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Pencil className="size-4" /> Edit plan &amp; resend
                  </button>
                )}
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => renameDoc(d)}
                    className="min-h-[44px] rounded-[14px] bg-[#201C19] text-white font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="size-3.5" /> Edit heading
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(d)}
                    className="min-h-[44px] rounded-[14px] bg-[#FF5A4E]/15 text-[#FF5A4E] font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="size-3.5" /> Delete
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setGiveTarget(d)}
                  className="w-full min-h-[44px] mt-2 rounded-[14px] bg-[#FF6A1A]/15 text-[#FF6A1A] font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Users className="size-4" /> Give to other clients
                </button>
              </div>
            )
          })
        )}
      </div>

      {/* Confirm upload */}
      {pending && (
        <div className="fixed inset-0 z-[60] flex items-end bg-black/75" onClick={() => !busy && setPending(null)}>
          <div className="w-full max-w-lg mx-auto rounded-t-[28px] bg-[#171412] text-white p-5 pb-8 max-h-[85vh] overflow-y-auto shadow-[0_-10px_40px_rgba(0,0,0,0.8)]" onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto -mt-2 mb-4" />
            <p className="text-[#9A918A] text-sm">{clientName}</p>
            <h3 className="text-lg font-semibold mb-4">{KIND_LABEL[pending.kind]}</h3>
            <p className="text-sm text-[#9A918A] mb-1">File: {pending.file.name}</p>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={pending.kind === "other" ? "Heading (e.g. Blood test guide, Posing routine)" : "Name of the plan"}
              className="w-full h-14 rounded-[16px] bg-[#201C19] px-4 text-white text-base outline-none focus:ring-1 focus:ring-[#FF6A1A] mt-2 mb-3"
            />
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="Note for the client (optional)"
              className="w-full rounded-[16px] bg-[#201C19] px-4 py-3 text-white text-base outline-none focus:ring-1 focus:ring-[#FF6A1A] mb-4 resize-none"
            />

            <div className="mb-4">
              <ReminderPicker value={reminderDate} onChange={setReminderDate} />
            </div>

            {pending.kind !== "cycle" ? (
              <label className="flex items-center gap-3 text-base mb-5 cursor-pointer">
                <input type="checkbox" checked={saveTemplate} onChange={(e) => setSaveTemplate(e.target.checked)} className="size-6 accent-[#FF6A1A]" />
                Also save to reuse for other clients
              </label>
            ) : <div className="mb-5" />}
            <button type="button" disabled={busy} onClick={upload} className="w-full h-14 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-base flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer">
              <Upload className="size-5" /> {busy ? "Uploading…" : "Upload"}
            </button>
          </div>
        </div>
      )}

      {/* Saved templates */}
      {templateKind && (
        <div className="fixed inset-0 z-[60] flex items-end bg-black/75" onClick={() => { if (!busy) { setTemplateKind(null); setSelectedTemplate(null) } }}>
          <div className="w-full max-w-lg mx-auto rounded-t-[28px] bg-[#171412] text-white p-5 pb-8 max-h-[85vh] overflow-y-auto shadow-[0_-10px_40px_rgba(0,0,0,0.8)]" onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto -mt-2 mb-4" />
            <h3 className="text-lg font-semibold mb-4">Saved {templateKind} plans</h3>
            {selectedTemplate ? (
              <div className="space-y-4">
                <p className="text-white text-lg font-semibold">{selectedTemplate.title}</p>
                <ReminderPicker value={reminderDate} onChange={setReminderDate} />
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setSelectedTemplate(null)}
                    className="h-12 rounded-[14px] bg-[#201C19] text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => applyTemplate(selectedTemplate, reminderDate)}
                    className="h-12 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-sm cursor-pointer disabled:opacity-50"
                  >
                    {busy ? "Adding…" : "Add plan"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid gap-2">
                {templates.filter((t) => t.kind === templateKind).length === 0 ? (
                  <p className="text-[#9A918A] text-base">None saved yet.</p>
                ) : (
                  templates.filter((t) => t.kind === templateKind).map((t) => (
                    <button
                      key={t.id}
                      disabled={busy}
                      type="button"
                      onClick={() => {
                        setSelectedTemplate(t)
                        setReminderDate(inWeeks(4))
                      }}
                      className="min-h-14 rounded-[16px] bg-[#201C19] text-white font-semibold text-base px-4 py-2 text-left cursor-pointer disabled:opacity-50"
                    >
                      {t.title}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {giveTarget && (
        <GiveToClientsModal
          isOpen={true}
          onClose={() => setGiveTarget(null)}
          planId={giveTarget.id}
          planTitle={giveTarget.title}
          planType="pdf"
          kind={giveTarget.kind}
        />
      )}
    </div>
  )
}
