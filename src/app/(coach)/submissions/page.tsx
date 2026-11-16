"use client"

import { useState, useEffect, useMemo } from "react"
import { useAuth } from "@/hooks/useAuth"
import { getAllSubmissions } from "@/lib/store"
import { createClient } from "@/lib/supabase/client"
import { motion } from "motion/react"
import HomeSheet from "@/components/coach/HomeSheet"
import {
  FileText, Search, Clock, ChevronRight, CheckCircle2, Trash2
} from "lucide-react"
import toast from "react-hot-toast"
import { SignedImage } from "@/components/shared/SignedImage"
import { isPhotoPathValue } from "@/components/forms/ConversationalFormComponents"
import { openUrl } from "@/lib/utils"
import Link from "next/link"
import { fieldLabel, orderedEntries } from "@/lib/form-fields"

type Submission = {
  id: string
  clientId: string
  clientName: string
  formType: "standard_joining" | "antenatal_joining" | "checkin" | "enquiry"
  status: string
  submittedAt: string
  formData: Record<string, unknown>
}

export default function CoachSubmissionsPage() {
  const { user } = useAuth()
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedFormType, setSelectedFormType] = useState<string>("all")
  const [activeSubmission, setActiveSubmission] = useState<Submission | null>(null)
  // "Attach to a client": a joining form someone filled from the public link has no client yet.
  const [clientOptions, setClientOptions] = useState<{ id: string; user_id: string; name: string }[]>([])
  const [attachTo, setAttachTo] = useState("")
  const [attaching, setAttaching] = useState(false)
  const [fillForClient, setFillForClient] = useState("")

  useEffect(() => {
    if (!user?.id) return
    setLoading(true)
    getAllSubmissions(user.id).then(res => {
      setSubmissions(res)
      setLoading(false)
      // /submissions?open=<id> (from a client profile) opens that form straight away
      const openId = new URLSearchParams(window.location.search).get("open")
      const hit = openId ? res.find((s) => s.id === openId) : null
      if (hit) setActiveSubmission(hit)
    }).catch(() => setLoading(false))
  }, [user?.id])

  const filteredSubmissions = useMemo(() => {
    return submissions.filter(sub => {
      const matchesSearch = sub.clientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                            sub.formType.toLowerCase().includes(searchTerm.toLowerCase())
      const matchesType = selectedFormType === "all" || sub.formType === selectedFormType
      return matchesSearch && matchesType
    })
  }, [submissions, searchTerm, selectedFormType])

  const isJoining = (t: string) => t === "standard_joining" || t === "antenatal_joining"

  useEffect(() => { setAttachTo("") }, [activeSubmission?.id])

  useEffect(() => {
    if (clientOptions.length) return
    const supabase = createClient()
    ;(async () => {
      const { data: cs } = await supabase.from("clients").select("id, user_id").order("created_at", { ascending: false })
      const rows = (cs ?? []) as { id: string; user_id: string }[]
      if (!rows.length) return
      const { data: ps } = await supabase.from("profiles").select("id, name").in("id", rows.map((c) => c.user_id))
      const names = new Map(((ps ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]))
      setClientOptions(rows.map((c) => ({ id: c.id, user_id: c.user_id, name: names.get(c.user_id) || "Client" })))
    })()
  }, [clientOptions.length])

  async function handleAttach(sub: Submission) {
    const c = clientOptions.find((x) => x.id === attachTo)
    if (!c || attaching) return
    setAttaching(true)
    const supabase = createClient()
    const { error } = await supabase.from("form_submissions").update({ client_id: c.id, user_id: c.user_id }).eq("id", sub.id)
    setAttaching(false)
    if (error) { toast.error("Could not attach. Try again."); return }
    const next = { ...sub, clientId: c.id, clientName: c.name }
    setSubmissions((prev) => prev.map((s) => (s.id === sub.id ? next : s)))
    setActiveSubmission(next)
    toast.success(`Attached to ${c.name}`)
  }

  async function handleMarkContacted(sub: Submission) {
    const supabase = createClient()
    const { error } = await supabase.from("form_submissions").update({ status: "contacted" }).eq("id", sub.id)
    if (error) {
      toast.error("Failed to update lead")
      return
    }
    setSubmissions(prev => prev.map(s => s.id === sub.id ? { ...s, status: "contacted" } : s))
    setActiveSubmission(prev => prev && prev.id === sub.id ? { ...prev, status: "contacted" } : prev)
    toast.success("Marked as contacted")
  }

  async function handleDeleteSubmission(sub: Submission) {
    if (!window.confirm(`Are you sure you want to delete this submission for ${sub.clientName}? Any uploaded photos and private medical files will be permanently removed.`)) {
      return
    }
    try {
      const res = await fetch(`/api/coach/submissions/${sub.id}`, { method: "DELETE" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Could not delete submission")
        return
      }
      toast.success("Submission deleted")
      setSubmissions((prev) => prev.filter((s) => s.id !== sub.id))
      if (activeSubmission?.id === sub.id) {
        setActiveSubmission(null)
      }
    } catch {
      toast.error("Could not delete submission")
    }
  }

  const getFormLabel = (type: string) => {
    switch (type) {
      case "standard_joining": return "Standard Joining Questionnaire"
      case "antenatal_joining": return "AN-PN Questionnaire"
      case "checkin": return "Check-in Form"
      case "enquiry": return "New Enquiry"
      default: return type
    }
  }

  const getFormBadge = (type: string) => {
    switch (type) {
      case "standard_joining": return "bg-[#FF6A1A]/15 text-[#FF6A1A]"
      case "antenatal_joining": return "bg-pink-500/15 text-pink-300"
      case "checkin": return "bg-[#3DD68C]/15 text-[#3DD68C]"
      case "enquiry": return "bg-violet-500/15 text-violet-300"
      default: return "bg-[#201C19] text-[#B8B0A9]"
    }
  }

  const filterTabs = [
    { key: "all", label: "All Types" },
    { key: "enquiry", label: "Leads" },
    { key: "standard_joining", label: "Standard" },
    { key: "antenatal_joining", label: "AN-PN" },
    { key: "checkin", label: "Check-in" },
  ]

  return (
    <div className="min-h-screen bg-[#0E0C0B] text-white overflow-x-hidden">
      <div className="px-5 pt-8 pb-44 max-w-lg mx-auto space-y-5">

        {/* Top Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-white leading-tight">Questionnaires &amp; Submissions</h1>
            <p className="text-sm text-[#9A918A] mt-1">
              View filled questionnaires, attach a questionnaire to a client, or fill one yourself for a client.
            </p>
          </div>
          <span className="shrink-0 px-3 py-1.5 rounded-full bg-[#171412] text-xs text-[#B8B0A9] font-medium">
            Total: <strong className="text-[#FF6A1A] tabular-nums">{submissions.length}</strong>
          </span>
        </div>

        {/* Fill questionnaire for a client bar */}
        <div className="rounded-[22px] bg-[#171412] p-4 flex flex-col gap-3">
          <div>
            <p className="text-base font-semibold text-white">Fill questionnaire for a client</p>
            <p className="text-xs text-[#9A918A] mt-0.5">Pick a client to open the Lifestyle &amp; Health Questionnaire on their behalf.</p>
          </div>
          <div className="flex flex-col gap-2">
            <select
              value={fillForClient}
              onChange={(e) => setFillForClient(e.target.value)}
              aria-label="Choose client"
              className="w-full h-12 rounded-[14px] bg-[#201C19] px-3 text-sm text-white outline-none focus:ring-1 focus:ring-[#FF6A1A]"
            >
              <option value="">Choose client…</option>
              {clientOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <Link
              href={fillForClient ? `/questionnaire?client=${fillForClient}` : "#"}
              onClick={(e) => { if (!fillForClient) { e.preventDefault(); toast.error("Choose a client first") } }}
              className={`px-4 h-12 rounded-[14px] text-sm font-bold flex items-center justify-center whitespace-nowrap ${
                fillForClient ? "bg-[#FF6A1A] text-black" : "bg-[#201C19] text-[#9A918A]"
              }`}
            >
              Fill questionnaire →
            </Link>
          </div>
        </div>

        {/* Filters & Search */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 size-5 text-[#9A918A]" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search by client name..."
              aria-label="Search submissions"
              className="w-full h-12 rounded-[16px] bg-[#171412] pl-12 pr-4 text-base text-white placeholder:text-[#9A918A] outline-none focus:ring-1 focus:ring-[#FF6A1A]"
            />
          </div>
          <div className="-mx-5 px-5 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {filterTabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setSelectedFormType(tab.key)}
                className={`h-11 px-4 rounded-full text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedFormType === tab.key
                    ? "bg-[#FF6A1A] text-black"
                    : "bg-[#171412] text-[#B8B0A9]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Submissions List */}
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-28 rounded-[22px] bg-[#171412] animate-pulse" />)}
          </div>
        ) : filteredSubmissions.length === 0 ? (
          <div className="rounded-[22px] bg-[#171412] py-12 px-4 text-center space-y-3">
            <FileText className="size-10 mx-auto text-[#9A918A]" />
            <p className="text-base font-semibold text-white">No submissions found</p>
            <p className="text-sm text-[#9A918A]">Submissions will appear here once clients complete their forms.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {filteredSubmissions.map(sub => (
              <motion.div
                key={sub.id}
                whileTap={{ scale: 0.98 }}
                onClick={() => setActiveSubmission(sub)}
                className="rounded-[22px] bg-[#171412] p-4 space-y-3 cursor-pointer min-w-0"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="size-11 rounded-full bg-[#201C19] flex items-center justify-center text-sm font-semibold text-[#B8B0A9] shrink-0">
                      {sub.clientName.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-base text-white truncate">{sub.clientName}</h3>
                      <p className="text-xs text-[#9A918A] flex items-center gap-1 mt-0.5">
                        <Clock className="size-3" />
                        {new Date(sub.submittedAt).toLocaleDateString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDeleteSubmission(sub)
                    }}
                    aria-label="Delete submission"
                    className="size-11 shrink-0 grid place-items-center rounded-full text-[#FF5A4E] hover:bg-[#FF5A4E]/15 transition-colors cursor-pointer"
                    title="Delete submission"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${getFormBadge(sub.formType)}`}>
                      {getFormLabel(sub.formType)}
                    </span>
                    {isJoining(sub.formType) && (
                      sub.clientId ? (
                        <span className="text-[11px] font-semibold text-[#3DD68C] flex items-center gap-0.5"><CheckCircle2 className="size-3" /> Attached</span>
                      ) : (
                        <span className="text-[11px] font-semibold text-[#F5B544]">Tap to attach to client</span>
                      )
                    )}
                    {sub.formType === "enquiry" && (
                      sub.status === "contacted" ? (
                        <span className="text-[11px] font-semibold text-[#3DD68C] flex items-center gap-0.5"><CheckCircle2 className="size-3" /> Contacted</span>
                      ) : (
                        <span className="text-[11px] font-semibold text-[#F5B544]">New</span>
                      )
                    )}
                  </div>
                  <span className="text-sm font-semibold text-[#FF6A1A] flex items-center gap-0.5 shrink-0">
                    View <ChevronRight className="size-4" />
                  </span>
                </div>
              </motion.div>
            ))}
          </div>
        )}

        {/* Submission Detail: bottom sheet */}
        <HomeSheet
          open={!!activeSubmission}
          onClose={() => setActiveSubmission(null)}
          title={
            activeSubmission ? (
              <span className="block">
                <span className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-semibold ${getFormBadge(activeSubmission.formType)}`}>
                  {getFormLabel(activeSubmission.formType)}
                </span>
                <span className="block mt-1.5 break-words">{activeSubmission.clientName}</span>
              </span>
            ) : ""
          }
          subtitle={activeSubmission ? `Submitted on ${new Date(activeSubmission.submittedAt).toLocaleString("en-IN")}` : null}
          footer={
            activeSubmission ? (
              <div className="space-y-2">
                {isJoining(activeSubmission.formType) && (
                  <div className="rounded-[16px] bg-[#201C19] p-3">
                    {activeSubmission.clientId ? (
                      <p className="text-sm text-white">
                        Saved on client profile:{" "}
                        <Link href={`/clients/${activeSubmission.clientId}`} className="font-bold text-[#FF6A1A] underline">{activeSubmission.clientName}</Link>
                      </p>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-xs font-medium text-[#9A918A]">Not on any client yet</p>
                        <div className="flex gap-2">
                          <select
                            value={attachTo}
                            onChange={(e) => setAttachTo(e.target.value)}
                            aria-label="Attach to a client"
                            className="flex-1 min-w-0 h-11 rounded-[12px] bg-[#0E0C0B] px-3 text-sm text-white"
                          >
                            <option value="">Attach to a client…</option>
                            {clientOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                          <button
                            onClick={() => handleAttach(activeSubmission)}
                            disabled={!attachTo || attaching}
                            className="px-5 h-11 rounded-[12px] bg-[#FF6A1A] text-sm font-bold text-black disabled:opacity-50 shrink-0"
                          >
                            {attaching ? "Attaching…" : "Attach"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleDeleteSubmission(activeSubmission)}
                    className="min-h-[48px] rounded-[14px] bg-[#FF5A4E]/15 text-sm font-bold text-[#FF5A4E] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="size-4" /> Delete Submission
                  </button>
                  <button
                    onClick={() => setActiveSubmission(null)}
                    className="min-h-[48px] rounded-[14px] bg-[#FF6A1A] text-sm font-bold text-black cursor-pointer"
                  >
                    Close Review
                  </button>
                  {activeSubmission.formType === "enquiry" && activeSubmission.status !== "contacted" && (
                    <button
                      onClick={() => handleMarkContacted(activeSubmission)}
                      className="col-span-2 min-h-[48px] rounded-[14px] bg-[#3DD68C] text-sm font-bold text-black flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CheckCircle2 className="size-4" /> Mark Contacted
                    </button>
                  )}
                </div>
              </div>
            ) : null
          }
        >
          {activeSubmission && (
            <div className="space-y-4 text-sm">
              {(() => {
                const measureUnit = typeof activeSubmission.formData?.measure_unit === "string" ? activeSubmission.formData.measure_unit : undefined
                return orderedEntries(activeSubmission.formData).map(([key, value]) => {
                  if (!value || (Array.isArray(value) && value.length === 0)) return null

                  if (typeof value === "string" && value.startsWith("data:image")) {
                    return (
                      <div key={key} className="space-y-2">
                        <p className="text-xs font-semibold text-[#FF6A1A]">{fieldLabel(key, measureUnit)}</p>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={value} alt={key} className="max-h-60 max-w-full rounded-[14px] object-contain bg-[#201C19]" />
                      </div>
                    )
                  }

                  if (typeof value === "string" && isPhotoPathValue(value)) {
                    return (
                      <div key={key} className="space-y-2">
                        <p className="text-xs font-semibold text-[#FF6A1A]">{fieldLabel(key, measureUnit)}</p>
                        <SignedImage path={value} alt={key} className="max-h-60 max-w-full rounded-[14px] object-contain bg-[#201C19]" />
                      </div>
                    )
                  }

                  if (Array.isArray(value) && value.some(v => typeof v === "string" && (v.startsWith("data:") || isPhotoPathValue(v) || /^[^/]+\/[^/]+\.pdf$/i.test(v)))) {
                    return (
                      <div key={key} className="space-y-2">
                        <p className="text-xs font-semibold text-[#FF6A1A]">{fieldLabel(key, measureUnit)} ({value.length} files)</p>
                        <div className="flex flex-wrap gap-2">
                          {value.map((f, i) => (
                            f.startsWith("data:image") ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img key={i} src={f} alt={`File ${i}`} className="size-24 rounded-[12px] object-cover" />
                            ) : isPhotoPathValue(f) ? (
                              <SignedImage key={i} path={f} alt={`File ${i}`} className="size-24 rounded-[12px] object-cover" />
                            ) : (
                              <button
                                key={i}
                                type="button"
                                onClick={async () => {
                                  const res = await fetch(`/api/checkin/photo-url?path=${encodeURIComponent(f)}`)
                                  const d = await res.json().catch(() => ({}))
                                  if (d.url) openUrl(d.url)
                                }}
                                className="min-h-[44px] px-3 rounded-[12px] bg-[#201C19] text-xs text-[#FF6A1A] flex items-center gap-2 cursor-pointer"
                              >
                                <FileText className="size-4" /> Open document #{i + 1}
                              </button>
                            )
                          ))}
                        </div>
                      </div>
                    )
                  }

                  if (typeof value === "object" && !Array.isArray(value)) {
                    return (
                      <div key={key} className="p-4 rounded-[18px] bg-[#201C19] space-y-3">
                        <h4 className="font-semibold text-sm text-[#FF6A1A]">{fieldLabel(key, measureUnit)}</h4>
                        <div className="grid grid-cols-1 gap-3 text-xs">
                          {orderedEntries(value as Record<string, unknown>).map(([subK, subV]) => (
                            subV ? (
                              <div key={subK} className="space-y-1">
                                <span className="text-[#9A918A] text-xs font-medium block">{fieldLabel(subK, measureUnit)}</span>
                                <span className="text-white font-medium block break-words">{String(subV)}</span>
                              </div>
                            ) : null
                          ))}
                        </div>
                      </div>
                    )
                  }

                  return (
                    <div key={key} className="border-b border-white/5 pb-3">
                      <span className="text-xs font-medium text-[#9A918A] block">{fieldLabel(key, measureUnit)}</span>
                      <p className="text-sm font-medium text-white mt-0.5 whitespace-pre-wrap break-words">{String(value)}</p>
                    </div>
                  )
                })
              })()}
            </div>
          )}
        </HomeSheet>
      </div>
    </div>
  )
}
