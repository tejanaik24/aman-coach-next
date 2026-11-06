"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import toast from "react-hot-toast"
import { Dumbbell, Salad, FileText, Upload, Trash2, Pencil, Users } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { openUrl } from "@/lib/utils"
import GiveToClientsModal from "@/components/coach/GiveToClientsModal"
import HomeSheet from "@/components/coach/HomeSheet"
import { cacheGet, cacheSet } from "@/lib/page-cache"

type Kind = "workout" | "diet"

interface Template {
  id: string
  kind: Kind
  title: string
  note: string | null
  created_at: string
}

const BUCKET = "client-documents"
const MAX_BYTES = 15 * 1024 * 1024

// Aman's saved plans (PDFs). He sends one to a client from that client's page.
export default function PlansLibraryPage() {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [kind, setKind] = useState<Kind>("workout")
  const [templates, setTemplates] = useState<Template[] | null>(cacheGet<Template[]>("plans") ?? null)
  const [pending, setPending] = useState<{ file: File; kind: Kind } | null>(null)
  const [title, setTitle] = useState("")
  const [busy, setBusy] = useState(false)
  const [giveTarget, setGiveTarget] = useState<{ id: string; title: string; kind: Kind } | null>(null)

  const load = useCallback(async () => {
    const supabase = createClient()
    const { data } = await supabase
      .from("client_documents")
      .select("id, kind, title, note, created_at")
      .eq("is_template", true)
      .order("created_at", { ascending: false })
    if (data) cacheSet("plans", data)
    setTemplates((data ?? []) as Template[])
  }, [])

  useEffect(() => { load() }, [load])

  function choose(k: Kind) {
    setKind(k)
    fileRef.current?.click()
  }

  function onFile(file: File | undefined) {
    if (!file) return
    if (file.size > MAX_BYTES) { toast.error("File is too big (max 15 MB)"); return }
    setPending({ file, kind })
    setTitle(file.name.replace(/\.[^.]+$/, ""))
    if (fileRef.current) fileRef.current.value = ""
  }

  async function upload() {
    if (!pending) return
    setBusy(true)
    try {
      const res = await fetch("/api/coach/documents/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: pending.file.name }),
      })
      const { path, token, error } = await res.json()
      if (!res.ok) throw new Error(error ?? "Upload failed")
      const supabase = createClient()
      const up = await supabase.storage.from(BUCKET).uploadToSignedUrl(path, token, pending.file)
      if (up.error) throw up.error
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error("Not signed in")
      const ins = await supabase.from("client_documents").insert({
        coach_id: user.id,
        client_id: null,
        kind: pending.kind,
        title: title.trim() || (pending.kind === "workout" ? "Workout plan" : "Diet plan"),
        file_path: path,
        is_template: true,
      })
      if (ins.error) throw ins.error
      toast.success("Saved to your plans")
      setPending(null)
      load()
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Upload failed. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function open(id: string) {
    const res = await fetch(`/api/documents/${id}/url`)
    const body = await res.json().catch(() => ({}))
    if (!res.ok || !body.url) { toast.error("Could not open the file"); return }
    openUrl(body.url)
  }

  async function rename(t: Template) {
    const next = window.prompt("Plan name", t.title)
    if (next === null) return
    const title = next.trim()
    if (!title) { toast.error("Enter a plan name"); return }
    const supabase = createClient()
    const { data, error } = await supabase.from("client_documents").update({ title }).eq("id", t.id).select("id")
    if (error || !data || data.length !== 1) { toast.error("Could not save. Try again."); return }
    setTemplates((ts) => (ts ?? []).map((x) => (x.id === t.id ? { ...x, title } : x)))
    toast.success("Plan renamed")
  }

  async function remove(t: Template) {
    if (!window.confirm(`Remove "${t.title}" from your saved plans? Clients who already have it keep it.`)) return
    const supabase = createClient()
    const { data, error } = await supabase.from("client_documents").delete().eq("id", t.id).select("id")
    if (error || !data || data.length !== 1) { toast.error("Could not delete. Try again."); return }
    setTemplates((ts) => (ts ?? []).filter((x) => x.id !== t.id))
  }

  const group = (k: Kind) => (templates ?? []).filter((t) => t.kind === k)

  return (
    <div className="min-h-screen bg-[#0E0C0B] text-white">
      <div className="px-5 pt-8 pb-44 max-w-lg mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-semibold leading-tight">Plans</h1>
          <p className="text-[#9A918A] text-base mt-1">Save your PDF plans here. To send one, open a client and tap Plans.</p>
        </div>

        <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />

        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => choose("workout")} className="min-h-[104px] rounded-[22px] bg-[#171412] text-white font-semibold text-sm flex flex-col items-center justify-center gap-2.5 cursor-pointer active:scale-95 transition-transform">
            <span className="size-10 rounded-full bg-[#FF6A1A] text-black flex items-center justify-center"><Dumbbell className="size-5" /></span> Add workout plan
          </button>
          <button type="button" onClick={() => choose("diet")} className="min-h-[104px] rounded-[22px] bg-[#171412] text-white font-semibold text-sm flex flex-col items-center justify-center gap-2.5 cursor-pointer active:scale-95 transition-transform">
            <span className="size-10 rounded-full bg-[#FF6A1A] text-black flex items-center justify-center"><Salad className="size-5" /></span> Add diet plan
          </button>
        </div>

        {(["workout", "diet"] as Kind[]).map((k) => (
          <section key={k} className="space-y-3">
            <h2 className="text-base font-semibold">{k === "workout" ? "Workout plans" : "Diet plans"}</h2>
            {templates === null ? (
              <div className="h-20 rounded-[22px] animate-pulse bg-[#171412]" />
            ) : group(k).length === 0 ? (
              <p className="text-[#9A918A] text-sm">None saved yet. Tap Add {k} plan above.</p>
            ) : (
              group(k).map((t) => (
                <div key={t.id} className="rounded-[22px] bg-[#171412] p-4">
                  <div className="flex items-start gap-3">
                    <FileText className="size-6 text-[#FF6A1A] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-semibold leading-tight break-words">{t.title}</p>
                      <p className="text-[#9A918A] text-sm mt-0.5">Saved {format(new Date(t.created_at), "d MMM yyyy")}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mt-3">
                    <button type="button" onClick={() => open(t.id)} className="min-h-[48px] rounded-[14px] bg-[#201C19] text-white font-semibold text-sm cursor-pointer">Open</button>
                    <button type="button" onClick={() => rename(t)} className="min-h-[48px] rounded-[14px] bg-[#201C19] text-white font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer">
                      <Pencil className="size-4" /> Rename
                    </button>
                    <button type="button" onClick={() => remove(t)} className="min-h-[48px] rounded-[14px] bg-[#FF5A4E]/15 text-[#FF5A4E] font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer">
                      <Trash2 className="size-4" /> Remove
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGiveTarget({ id: t.id, title: t.title, kind: t.kind })}
                    className="w-full min-h-[48px] mt-2 rounded-[14px] bg-[#FF6A1A]/15 text-[#FF6A1A] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Users className="size-4" /> Give to clients
                  </button>
                </div>
              ))
            )}
          </section>
        ))}

        <button type="button" onClick={() => router.push("/plans/library")} className="w-full min-h-[52px] rounded-[16px] bg-[#201C19] text-white font-semibold text-sm cursor-pointer">
          My plan library & templates
        </button>
        <button type="button" onClick={() => router.push("/plans/macros")} className="w-full min-h-[52px] rounded-[16px] bg-[#201C19] text-white font-semibold text-sm cursor-pointer">
          Macros tracker (all clients)
        </button>
      </div>

      <HomeSheet
        open={!!pending}
        onClose={() => { if (!busy) setPending(null) }}
        title={pending ? (pending.kind === "workout" ? "Workout plan" : "Diet plan") : ""}
        subtitle={pending ? `File: ${pending.file.name}` : null}
        footer={
          <button type="button" disabled={busy} onClick={upload} className="w-full h-14 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-base flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer">
            <Upload className="size-5" /> {busy ? "Uploading…" : "Save plan"}
          </button>
        }
      >
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Name of the plan" aria-label="Name of the plan" className="w-full h-14 rounded-[16px] bg-[#201C19] px-4 text-white text-base outline-none focus:ring-1 focus:ring-[#FF6A1A]" />
      </HomeSheet>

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
