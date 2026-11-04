"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { motion, AnimatePresence } from "motion/react"
import { ClipboardCheck, ChevronRight, Trash2 } from "lucide-react"
import { format } from "date-fns"
import { createClient } from "@/lib/supabase/client"
import { openUrl } from "@/lib/utils"
import toast from "react-hot-toast"
import type { Checkin, Client, Profile } from "@/types"

type TabKey = "pending" | "reviewed"

interface CheckinWithClient extends Checkin {
  clientName: string
  clientId: string
}

function getInitials(name: string): string {
  return name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()
}

async function openCheckinFile(path: string) {
  try {
    const res = await fetch(`/api/checkin/photo-url?path=${encodeURIComponent(path)}`)
    if (!res.ok) throw new Error()
    const { url } = await res.json()
    openUrl(url)
  } catch {
    toast.error("Could not open file")
  }
}

function CheckinCardSkeleton() {
  return <div className="bg-[#171412] rounded-[22px] h-24 animate-pulse" />
}

export default function CheckinsPage() {
  const router = useRouter()
  const supabase = createClient()

  const [tab, setTab] = useState<TabKey>("pending")
  const [pending, setPending] = useState<CheckinWithClient[]>([])
  const [reviewed, setReviewed] = useState<CheckinWithClient[]>([])
  const [isLoading, setIsLoading] = useState(true)

  const fetchData = useCallback(async () => {
    setIsLoading(true)
    try {
      const { data: userData } = await supabase.auth.getUser()
      if (!userData.user) return

      const coachId = userData.user.id

      const { data: clientRows } = await supabase.from("clients").select("id, user_id").eq("coach_id", coachId)
      const clients = (clientRows as Pick<Client, "id" | "user_id">[] | null) ?? []
      if (clients.length === 0) { setPending([]); setReviewed([]); return }

      const clientIds = clients.map((c) => c.id)
      const userIds = clients.map((c) => c.user_id).filter((uid): uid is string => uid !== null)

      const userIdByClientId = new Map<string, string>()
      for (const c of clients) if (c.user_id) userIdByClientId.set(c.id, c.user_id)

      const { data: profileRows } = await supabase.from("profiles").select("id, name").in("id", userIds)
      const profiles = (profileRows as Pick<Profile, "id" | "name">[] | null) ?? []
      const nameByUserId = new Map<string, string>()
      for (const p of profiles) nameByUserId.set(p.id, p.name)

      function resolveClientName(clientId: string): string {
        const uid = userIdByClientId.get(clientId)
        if (!uid) return "Unknown"
        return nameByUserId.get(uid) ?? "Unknown"
      }

      const { data: pendingRows } = await supabase
        .from("checkins")
        .select("*")
        .in("client_id", clientIds)
        .is("reviewed_at", null)
        .order("submitted_at", { ascending: false })

      setPending(((pendingRows as Checkin[] | null) ?? []).map((c) => ({ ...c, clientName: resolveClientName(c.client_id), clientId: c.client_id })))

      const { data: reviewedRows } = await supabase
        .from("checkins")
        .select("*")
        .in("client_id", clientIds)
        .not("reviewed_at", "is", null)
        .order("submitted_at", { ascending: false })
        .limit(20)

      setReviewed(((reviewedRows as Checkin[] | null) ?? []).map((c) => ({ ...c, clientName: resolveClientName(c.client_id), clientId: c.client_id })))
    } catch {
      toast.error("Failed to load check-ins")
    } finally {
      setIsLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  async function handleDeleteCheckin(e: React.MouseEvent, cId: string, clientName: string) {
    e.stopPropagation()
    if (!window.confirm(`Are you sure you want to delete this check-in for ${clientName}?`)) return
    const { error } = await supabase.from("checkins").delete().eq("id", cId)
    if (error) { toast.error("Could not delete check-in: " + error.message); return }
    setPending((prev) => prev.filter((c) => c.id !== cId))
    setReviewed((prev) => prev.filter((c) => c.id !== cId))
    toast.success("Check-in deleted")
  }

  const activeList = tab === "pending" ? pending : reviewed

  const tabs: { key: TabKey; label: string }[] = [
    { key: "pending", label: "Pending" },
    { key: "reviewed", label: "Reviewed" },
  ]

  return (
    <div className="px-5 pt-8 space-y-5 pb-44 bg-[#0E0C0B] text-white min-h-screen max-w-lg mx-auto overflow-x-hidden">
      {/* Header */}
      <div className="flex items-center gap-2">
        <h1 className="text-2xl font-semibold text-white leading-tight">
          Check-in Queue
        </h1>
        {!isLoading && pending.length > 0 && (
          <span className="text-xs font-bold text-black bg-[#FF6A1A] px-2.5 py-0.5 rounded-full tabular-nums">{pending.length}</span>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-2 select-none">
        {tabs.map((t) => {
          const isSelected = tab === t.key
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`h-11 px-5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                isSelected ? "bg-[#FF6A1A] text-black" : "bg-[#171412] text-[#B8B0A9]"
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <CheckinCardSkeleton key={i} />)}
        </div>
      ) : activeList.length === 0 ? (
        <div className="bg-[#171412] rounded-[22px] py-12 flex flex-col items-center gap-3 px-4">
          <ClipboardCheck className="size-10 text-[#9A918A]" />
          <div className="text-center">
            <p className="text-white font-semibold">
              {tab === "pending" ? "All caught up!" : "No reviewed check-ins"}
            </p>
            <p className="text-sm text-[#9A918A] mt-1">
              {tab === "pending" ? "No pending check-ins" : "Reviewed check-ins will appear here"}
            </p>
          </div>
        </div>
      ) : (
        <AnimatePresence mode="wait">
          <motion.div key={tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
            {activeList.map((checkin) => {
              const initials = getInitials(checkin.clientName)
              const isReviewed = tab === "reviewed"
              const avgScore =
                [checkin.adherence_workout, checkin.adherence_nutrition].filter((v): v is number => v !== null).reduce((a, b, _, arr) => a + b / arr.length, 0) || null

              return (
                <motion.div
                  key={checkin.id}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => router.push(`/clients/${checkin.clientId}?tab=checkins&open=${checkin.id}`)}
                  className={`bg-[#171412] rounded-[22px] p-4 flex items-start gap-3 cursor-pointer ${isReviewed ? "opacity-70" : ""}`}
                >
                  <div className="relative flex-shrink-0">
                    <div className="w-10 h-10 rounded-full bg-[#201C19] flex items-center justify-center">
                      <span className="text-[#B8B0A9] text-xs font-semibold">{initials}</span>
                    </div>
                    {!isReviewed && <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#FF6A1A] ring-2 ring-[#171412]" />}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-white font-semibold text-sm truncate">{checkin.clientName}</p>
                        <p className="text-[#9A918A] text-xs mt-0.5">
                          {checkin.week_number ? `Week ${checkin.week_number} · ` : ""}{format(new Date(checkin.submitted_at), "d MMM yyyy")}
                        </p>
                        {(() => {
                          const v = (checkin.form_data as unknown as Record<string, unknown> | null)?.bca_report
                          const path = Array.isArray(v) && typeof v[0] === "string" ? v[0] : typeof v === "string" && v ? v : null
                          return (
                            <p className="text-xs mt-0.5">
                              {path ? (
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); openCheckinFile(path) }}
                                  className="text-[#FF6A1A] font-semibold underline cursor-pointer min-h-[44px] inline-flex items-center"
                                >
                                  Open BCA report
                                </button>
                              ) : (
                                <span className="text-[#9A918A]">No BCA report</span>
                              )}
                            </p>
                          )
                        })()}
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        {isReviewed ? (
                          <span className="text-[11px] text-[#9A918A] font-medium">Reviewed {format(new Date(checkin.reviewed_at!), "d MMM")}</span>
                        ) : (
                          <span className="text-[11px] text-black bg-[#FF6A1A] px-2.5 py-0.5 rounded-full font-bold">Review</span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleDeleteCheckin(e, checkin.id, checkin.clientName)}
                          className="size-11 grid place-items-center rounded-full text-[#FF5A4E] hover:bg-[#FF5A4E]/15 transition-colors cursor-pointer"
                          title="Delete check-in"
                        >
                          <Trash2 className="size-4" />
                        </button>
                        <ChevronRight className="size-3.5 text-[#9A918A]" />
                      </div>
                    </div>

                    {avgScore !== null && (
                      <div className="mt-2 flex items-center gap-1.5">
                        <div className="h-1.5 flex-1 bg-[#201C19] rounded-full overflow-hidden max-w-[100px]">
                          <div className="h-full rounded-full bg-[#FF6A1A]" style={{ width: `${(avgScore / 10) * 100}%` }} />
                        </div>
                        <span className="text-[11px] font-semibold text-[#9A918A] tabular-nums">{Math.round(avgScore)}/10</span>
                      </div>
                    )}
                  </div>
                </motion.div>
              )
            })}
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  )
}
