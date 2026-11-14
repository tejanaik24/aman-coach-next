"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { cacheGet, cacheSet } from "@/lib/page-cache"
import { motion, AnimatePresence } from "motion/react"
import {
  Plus,
  Check,
  MessageCircle,
  Send,
  IndianRupee,
  X,
  ChevronRight,
} from "lucide-react"
import { format, differenceInCalendarDays } from "date-fns"
import toast from "react-hot-toast"
import { createClient } from "@/lib/supabase/client"
import AddClientModal from "@/components/coach/AddClientModal"
import BroadcastModal from "@/components/coach/BroadcastModal"
import MessageAnyNumberModal from "@/components/coach/MessageAnyNumberModal"
import PaymentLinkModal from "@/components/coach/PaymentLinkModal"
import CoachPushCard from "@/components/coach/CoachPushCard"
import ProfileMenu from "@/components/shared/ProfileMenu"
import ChangeDateSheet from "@/components/coach/ChangeDateSheet"
import { markInvoicePaid } from "@/lib/payments"
import { paidSoFar } from "@/lib/fee-math"
import {
  fetchQuickManage,
  waLink,
  TILE_LABELS,
  TILE_ORDER,
  type QMRow,
  type TileKey,
} from "@/lib/quick-manage"

type FollowupResult = "successful" | "again" | "wrong_number" | "rate_too_high" | "other"

const RESULTS: { key: FollowupResult; label: string }[] = [
  { key: "successful", label: "Successful" },
  { key: "again", label: "Follow up again" },
  { key: "wrong_number", label: "Wrong number" },
  { key: "rate_too_high", label: "Rate too high" },
  { key: "other", label: "Other" },
]

const AGAIN_CHIPS = [
  { label: "Tomorrow", days: 1 },
  { label: "In 3 days", days: 3 },
  { label: "In 1 week", days: 7 },
]

const TILE_HELPERS: Record<TileKey, string> = {
  followups: "People to call",
  plans: "Plans to send",
  payments: "Money to collect",
  renewals: "Plans ending soon",
  enquiries: "New people asking",
  checkins: "Updates to look at",
  silent: "Quiet for 10+ days",
  calls: "Calls booked today",
  birthdays: "Say happy birthday",
}

const TILE_INSTRUCTIONS: Record<TileKey, string> = {
  followups: "Call each person, then tap Done and pick how it went.",
  payments: "Send a WhatsApp reminder, or tap Paid when money arrives.",
  plans: "Review client progress and send their updated plan.",
  renewals: "Remind clients whose coaching package is finishing soon.",
  enquiries: "Contact new prospective clients who submitted a form.",
  checkins: "Review weekly check-in forms and progress photos.",
  silent: "Reach out to clients who haven't logged activity in 10+ days.",
  calls: "Attend scheduled consultation and feedback calls.",
  birthdays: "Send birthday greetings and celebrate client milestones.",
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}

type HomeCache = {
  rows: QMRow[]; coachId: string; coachEmail: string | null; coachName: string; coachAvatar: string | null
  collectedAmount: number; followupsDoneToday: number; checkinsReviewedToday: number
  weekStats: { dateStr: string; label: string; jobs: number; isToday: boolean }[]
  reminderStats: { delivered: number; read: number; failed: number; sent: number }
  todayFailedLogs: { id: string; reminder_type: string; error: string | null; phone: string | null }[]
}

export default function QuickManagePage() {
  const searchParams = useSearchParams()

  // Last Home data from this app session: shown instantly on return, refreshed by load() behind it.
  const hc = cacheGet<HomeCache>("home")
  const [rows, setRows] = useState<QMRow[] | null>(hc?.rows ?? null)
  const [openSheetTile, setOpenSheetTile] = useState<TileKey | null>(null)
  const [coachId, setCoachId] = useState<string | null>(hc?.coachId ?? null)
  const [coachName, setCoachName] = useState(hc?.coachName ?? "Aman")
  const [coachEmail, setCoachEmail] = useState<string | null>(hc?.coachEmail ?? null)
  const [coachAvatar, setCoachAvatar] = useState<string | null>(hc?.coachAvatar ?? null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isBroadcastOpen, setIsBroadcastOpen] = useState(false)
  const [isProfileOpen, setIsProfileOpen] = useState(false)
  const [todayStr, setTodayStr] = useState("")
  const [sheetRow, setSheetRow] = useState<QMRow | null>(null)
  const [pickingDate, setPickingDate] = useState(false)
  const [dateRow, setDateRow] = useState<QMRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [unreadMsgs, setUnreadMsgs] = useState(cacheGet<number>("home_unread") ?? 0)
  const [isMessageAnyOpen, setIsMessageAnyOpen] = useState(false)
  const [isPayLinkOpen, setIsPayLinkOpen] = useState(false)

  // First-time tip state
  const [showTip, setShowTip] = useState(false)

  // Three rings & week stats data
  const [collectedAmount, setCollectedAmount] = useState<number | null>(hc?.collectedAmount ?? null)
  const [followupsDoneToday, setFollowupsDoneToday] = useState<number | null>(hc?.followupsDoneToday ?? null)
  const [checkinsReviewedToday, setCheckinsReviewedToday] = useState<number | null>(hc?.checkinsReviewedToday ?? null)
  const [showRingExplanations, setShowRingExplanations] = useState(false)
  const [weekStats, setWeekStats] = useState<HomeCache["weekStats"] | null>(hc?.weekStats ?? null)

  // WhatsApp reminder stats
  const [reminderStats, setReminderStats] = useState(hc?.reminderStats ?? { delivered: 0, read: 0, failed: 0, sent: 0 })
  const [todayFailedLogs, setTodayFailedLogs] = useState<HomeCache["todayFailedLogs"]>(hc?.todayFailedLogs ?? [])
  const [showFailedLogs, setShowFailedLogs] = useState(false)

  // Session-local state for Remind buttons
  const [sentRemindIds, setSentRemindIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    try {
      if (localStorage.getItem("home_tip_seen") !== "1") {
        setShowTip(true)
      }
    } catch {
      // Ignore storage errors
    }
  }, [])

  const handleDismissTip = () => {
    setShowTip(false)
    try {
      localStorage.setItem("home_tip_seen", "1")
    } catch {
      // Ignore storage errors
    }
  }

  // Handle URL tile parameter
  const tileParam = searchParams.get("tile") as TileKey | null
  useEffect(() => {
    if (tileParam && TILE_ORDER.includes(tileParam)) {
      setOpenSheetTile(tileParam)
    }
  }, [tileParam])

  // Handle Escape key to close sheet
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenSheetTile(null)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  useEffect(() => {
    createClient()
      .from("whatsapp_inbound")
      .select("id", { count: "exact", head: true })
      .is("read_by_coach_at", null)
      .then(({ count }: { count: number | null }) => { cacheSet("home_unread", count ?? 0); setUnreadMsgs(count ?? 0) })
  }, [])

  useEffect(() => {
    setTodayStr(format(new Date(), "EEEE, d MMM"))
  }, [])

  const load = useCallback(async () => {
    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user ?? (await supabase.auth.getUser()).data.user
      if (!user) { setRows([]); return }
      const cId = user.id
      setCoachId(cId)
      setCoachEmail(user.email ?? null)

      const now = new Date()
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
      const startOfTodayIso = startOfToday.toISOString()

      const sevenDaysAgo = new Date(startOfToday.getTime() - 6 * 86400000)
      const sevenDaysAgoIso = sevenDaysAgo.toISOString()

      const [profileRes, list, clientsRes, followupsDoneRes, reminderLogRes] = await Promise.all([
        supabase.from("profiles").select("name, avatar_url").eq("id", cId).single(),
        fetchQuickManage(supabase, cId),
        supabase.from("clients").select("id").eq("coach_id", cId),
        supabase.from("followups").select("id, done_at").eq("coach_id", cId).gte("done_at", sevenDaysAgoIso),
        supabase.from("reminder_log").select("id, reminder_type, status, error, phone, sent_at").gte("sent_at", startOfTodayIso),
      ])

      if (profileRes.data) {
        setCoachName(profileRes.data.name || "Aman")
        setCoachAvatar(profileRes.data.avatar_url || "/images/aman/aman-avatar.jpg") // no upload in app yet
      }
      setRows(list)

      const clientIds = (clientsRes.data ?? []).map((c: { id: string }) => c.id)

      // Parallel fetch fees and checkins scoped to this coach's clients
      const [feesRes, checkinsReviewedRes] = await Promise.all([
        clientIds.length > 0
          ? supabase.from("fees").select("id, client_id, amount, amount_paid, status").in("client_id", clientIds)
          : Promise.resolve({ data: [] }),
        clientIds.length > 0
          ? supabase.from("checkins").select("id, reviewed_at").in("client_id", clientIds).gte("reviewed_at", sevenDaysAgoIso)
          : Promise.resolve({ data: [] }),
      ])

      // Collected fees calculation matching fees/page.tsx
      const feeRows = (feesRes.data || []) as { amount?: number | string | null; amount_paid?: number | string | null; status?: string | null }[]
      const collected = feeRows.reduce((t, f) => t + paidSoFar(f), 0)
      setCollectedAmount(collected)

      // Today's done counts
      const fToday = (followupsDoneRes.data ?? []).filter((f: { done_at: string | null }) => f.done_at && f.done_at >= startOfTodayIso).length
      const cToday = (checkinsReviewedRes.data ?? []).filter((c: { reviewed_at: string | null }) => c.reviewed_at && c.reviewed_at >= startOfTodayIso).length
      setFollowupsDoneToday(fToday)
      setCheckinsReviewedToday(cToday)

      // Week stats calculation (last 7 days)
      const days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(sevenDaysAgo.getTime() + i * 86400000)
        const dStr = format(d, "yyyy-MM-dd")
        const dayLabel = i === 6 ? "Today" : format(d, "EEE").slice(0, 2)
        return { dateStr: dStr, label: dayLabel, jobs: 0, isToday: i === 6 }
      })

      for (const f of followupsDoneRes.data ?? []) {
        if (!f.done_at) continue
        const dStr = f.done_at.slice(0, 10)
        const dayObj = days.find((d) => d.dateStr === dStr)
        if (dayObj) dayObj.jobs++
      }

      for (const c of checkinsReviewedRes.data ?? []) {
        if (!c.reviewed_at) continue
        const dStr = c.reviewed_at.slice(0, 10)
        const dayObj = days.find((d) => d.dateStr === dStr)
        if (dayObj) dayObj.jobs++
      }
      setWeekStats(days)

      // Reminder stats
      const rLogs = (reminderLogRes.data ?? []) as { id: string; reminder_type: string | null; status: string | null; error: string | null; phone: string | null }[]
      let delivered = 0
      let read = 0
      let failed = 0
      const failedList: { id: string; reminder_type: string; error: string | null; phone: string | null }[] = []

      for (const log of rLogs) {
        if (log.status === "delivered") delivered++
        else if (log.status === "read") read++
        else if (log.status === "failed" || log.error) {
          failed++
          failedList.push({
            id: log.id,
            reminder_type: log.reminder_type || "reminder",
            error: log.error,
            phone: log.phone,
          })
        }
      }
      setReminderStats({ delivered, read, failed, sent: rLogs.length })
      setTodayFailedLogs(failedList)

      cacheSet("home", {
        rows: list, coachId: cId, coachEmail: user.email ?? null,
        coachName: profileRes.data?.name || "Aman",
        coachAvatar: profileRes.data ? profileRes.data.avatar_url || "/images/aman/aman-avatar.jpg" : null,
        collectedAmount: collected, followupsDoneToday: fToday, checkinsReviewedToday: cToday, weekStats: days,
        reminderStats: { delivered, read, failed, sent: rLogs.length }, todayFailedLogs: failedList,
      } satisfies HomeCache)

    } catch (e) {
      console.error("Quick Manage load failed:", e)
      setLoadError(e instanceof Error ? e.message : "unknown error")
      setRows([])
    }
  }, [])

  useEffect(() => {
    load()
    fetch("/api/payments/razorpay/reconcile", { method: "POST" })
      .then((res) => res.json())
      .then((data) => {
        if (data?.marked > 0) load()
      })
      .catch(() => {})
  }, [load])

  const counts = useMemo(() => {
    const c = {} as Record<TileKey, number>
    for (const k of TILE_ORDER) c[k] = 0
    for (const r of rows ?? []) c[r.tile]++
    return c
  }, [rows])

  const paymentSummary = useMemo(() => {
    let totalAmount = 0
    let overdueCount = 0
    let overdueAmount = 0
    for (const r of rows ?? []) {
      if (r.tile === "payments" && r.action.kind === "paid") {
        totalAmount += r.action.amount
        if (r.action.isOverdue) {
          overdueCount++
          overdueAmount += r.action.amount
        }
      }
    }
    return { totalAmount, overdueCount, overdueAmount }
  }, [rows])

  const removeRow = (id: string) => setRows((rs) => (rs ?? []).filter((r) => r.id !== id))
  const totalTodo = TILE_ORDER.reduce((n, k) => n + counts[k], 0)

  // Most-late unpaid client row for Money Card
  const mostLatePayment = useMemo(() => {
    const lateList = (rows ?? []).filter(
      (r) => r.tile === "payments" && r.action.kind === "paid" && r.action.isOverdue && r.action.dueDate
    )
    if (lateList.length === 0) return null
    lateList.sort((a, b) => {
      const da = (a.action as { dueDate?: string }).dueDate || ""
      const db = (b.action as { dueDate?: string }).dueDate || ""
      return da.localeCompare(db)
    })
    const top = lateList[0]
    const d = new Date((top.action as { dueDate: string }).dueDate + "T00:00:00")
    const daysLate = Math.max(differenceInCalendarDays(new Date(), d), 1)
    return {
      row: top,
      daysLate,
      amount: (top.action as { amount: number }).amount,
    }
  }, [rows])

  // Greeting by time of day
  const greeting = useMemo(() => {
    const hour = new Date().getHours()
    const word = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"
    return `Good ${word}, ${coachName.trim().split(/\s+/)[0]}`
  }, [coachName])

  // Three Rings calculations
  const ringsData = useMemo(() => {
    const jobsDone = (followupsDoneToday ?? 0) + (checkinsReviewedToday ?? 0)
    const jobsTotal = jobsDone + totalTodo
    const jobsPct = jobsTotal > 0 ? jobsDone / jobsTotal : 0

    const collected = collectedAmount ?? 0
    const moneyTotal = collected + paymentSummary.totalAmount
    const moneyPct = moneyTotal > 0 ? collected / moneyTotal : 0

    const checkinsReviewed = checkinsReviewedToday ?? 0
    const checkinsTotal = checkinsReviewed + counts.checkins
    const checkinsPct = checkinsTotal > 0 ? checkinsReviewed / checkinsTotal : 0

    return {
      jobsDone,
      jobsTotal,
      jobsPct,
      collected,
      moneyTotal,
      moneyPct,
      checkinsReviewed,
      checkinsTotal,
      checkinsPct,
      isLoaded: collectedAmount !== null && followupsDoneToday !== null && checkinsReviewedToday !== null,
    }
  }, [followupsDoneToday, checkinsReviewedToday, totalTodo, collectedAmount, paymentSummary.totalAmount, counts.checkins])

  async function markPaid(r: QMRow) {
    if (r.action.kind !== "paid") return
    setBusy(true)
    const ok = await markInvoicePaid(r.action.feeId, r.name, r.phone ?? undefined)
    setBusy(false)
    if (ok) { toast.success(`${r.name} marked paid`); removeRow(r.id); load() }
    else toast.error("Could not mark paid. Try again.")
  }

  async function doneEnquiry(r: QMRow) {
    if (r.action.kind !== "enquiry") return
    const supabase = createClient()
    const { error } = await supabase
      .from("form_submissions")
      .update({ status: "reviewed", reviewed_at: new Date().toISOString(), reviewed_by: coachId })
      .eq("id", r.action.submissionId)
    if (error) { toast.error("Could not save. Try again."); return }
    removeRow(r.id)
    load()
  }

  async function saveFollowupResult(result: FollowupResult, againDays?: number) {
    if (!sheetRow || sheetRow.action.kind !== "followup" || !coachId) return
    const { followupId, clientId } = sheetRow.action
    setBusy(true)
    const supabase = createClient()
    const { error } = await supabase
      .from("followups")
      .update({ result, done_at: new Date().toISOString() })
      .eq("id", followupId)
    if (!error && result === "again" && againDays) {
      const due = format(new Date(Date.now() + againDays * 86400000), "yyyy-MM-dd")
      const originalType = sheetRow.action.kind === "followup" && sheetRow.action.type ? sheetRow.action.type : "checkin"
      await supabase.from("followups").insert({ client_id: clientId, coach_id: coachId, type: originalType, due_date: due })
    }
    setBusy(false)
    if (error) { toast.error("Could not save. Try again."); return }
    toast.success(result === "again" ? "Follow-up set" : "Saved")
    removeRow(sheetRow.id)
    setSheetRow(null)
    setPickingDate(false)
    load()
  }

  async function saveFollowupDate(newDate: string) {
    if (!dateRow || dateRow.action.kind !== "followup") return
    const { followupId, clientId, type } = dateRow.action
    const supabase = createClient()
    const { data, error } = await supabase.from("followups").update({ due_date: newDate, auto_created: false }).eq("id", followupId).select("id")
    if (error || !data || data.length !== 1) { toast.error("Could not save. Try again."); return }

    if (type === "checkin" && clientId) {
      const d = new Date(newDate + "T00:00:00")
      const now = new Date()
      now.setHours(0, 0, 0, 0)
      const diff = Math.round((d.getTime() - now.getTime()) / 86400000)
      if (diff <= 2) {
        try {
          await fetch("/api/coach/followups/early-reminder", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ followupId, clientId, dueDate: newDate }),
          })
        } catch (err) {
          console.warn("Early checkin reminder failed:", err)
        }
      }
    }

    toast.success("Follow-up date updated")
    removeRow(dateRow.id)
    setDateRow(null)
    load()
  }

  async function editFollowupNote(r: QMRow) {
    if (r.action.kind !== "followup") return
    const next = window.prompt("Follow-up note", r.action.note ?? "")
    if (next === null) return
    const note = next.trim()
    const supabase = createClient()
    const { data, error } = await supabase.from("followups").update({ note: note || null, auto_created: false }).eq("id", r.action.followupId).select("id")
    if (error || !data || data.length !== 1) { toast.error("Could not save. Try again."); return }
    toast.success("Note updated")
    load()
  }

  async function removeFollowup(r: QMRow) {
    if (r.action.kind !== "followup") return
    if (!window.confirm(`Are you sure you want to remove this follow-up for ${r.name}?`)) return
    const supabase = createClient()
    const { error } = await supabase.from("followups").delete().eq("id", r.action.followupId)
    if (error) { toast.error("Could not remove follow-up. Try again."); return }
    toast.success("Follow-up removed")
    removeRow(r.id)
    load()
  }

  const visibleSheetRows = (rows ?? []).filter((r) => r.tile === openSheetTile)

  // SVG Ring Constants
  const rJobs = 76
  const cJobs = 2 * Math.PI * rJobs
  const rMoney = 61
  const cMoney = 2 * Math.PI * rMoney
  const rCheckins = 46
  const cCheckins = 2 * Math.PI * rCheckins

  // Money card breakdown amounts
  const moneyCollected = collectedAmount ?? 0
  const moneyOverdue = paymentSummary.overdueAmount
  const moneyComing = Math.max(paymentSummary.totalAmount - paymentSummary.overdueAmount, 0)
  const moneyBarTotal = moneyCollected + paymentSummary.totalAmount

  const pctPaid = moneyBarTotal > 0 ? (moneyCollected / moneyBarTotal) * 100 : 0
  const pctLate = moneyBarTotal > 0 ? (moneyOverdue / moneyBarTotal) * 100 : 0
  const pctComing = moneyBarTotal > 0 ? (moneyComing / moneyBarTotal) * 100 : 0

  return (
    <div className="min-h-screen bg-[#0E0C0B] text-white">
      <div className="px-5 pt-8 pb-44 max-w-lg mx-auto space-y-5">
        {/* A) HEADER */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[#9A918A] text-xs font-medium">{todayStr}</p>
            <h1 className="text-xl font-semibold text-white mt-0.5 leading-snug">{greeting}</h1>
            <p className="text-[#9A918A] text-sm mt-0.5">
              {loadError
                ? "Could not load. Check internet and reopen."
                : rows === null
                  ? "Loading…"
                  : totalTodo === 0
                    ? "Nothing waiting. All done ✅"
                    : `${totalTodo} thing${totalTodo === 1 ? "" : "s"} need you today`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsProfileOpen(true)}
            aria-label="Open profile menu"
            className="shrink-0 p-1 rounded-full ring-1 ring-white/10 hover:ring-white/20 transition-all cursor-pointer min-w-[44px] min-h-[44px] flex items-center justify-center"
          >
            {coachAvatar ? (
              <img src={coachAvatar} alt={coachName} className="w-10 h-10 rounded-full object-cover" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-[#201C19] flex items-center justify-center text-white text-xs font-semibold">
                {getInitials(coachName)}
              </div>
            )}
          </button>
        </div>

        {/* B) FIRST-TIME TIP */}
        {showTip && (
          <div className="bg-[#171412] rounded-[20px] p-4 flex items-center justify-between gap-3">
            <p className="text-xs text-[#B8B0A9] leading-relaxed">
              Tap any box below to see who needs you. Finish a job and the rings fill up.
            </p>
            <button
              type="button"
              onClick={handleDismissTip}
              className="h-8 px-3.5 rounded-full bg-[#201C19] hover:bg-white/10 text-white text-xs font-semibold shrink-0 cursor-pointer transition-colors"
            >
              Got it
            </button>
          </div>
        )}

        {/* C) THREE RINGS */}
        <div
          onClick={() => setShowRingExplanations((prev) => !prev)}
          className="relative bg-[#171412] rounded-[22px] p-4 sm:p-5 flex items-center gap-3 sm:gap-5 cursor-pointer select-none overflow-hidden"
        >
          {/* Soft orange glow behind the ring */}
          <div className="absolute -left-6 top-1/2 -translate-y-1/2 w-44 h-44 bg-[#FF6A1A]/10 rounded-full blur-2xl pointer-events-none" />

          {/* SVG Rings Container */}
          <div className="relative w-[140px] h-[140px] sm:w-[156px] sm:h-[156px] shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 180 180" className="w-full h-full transform -rotate-90">
              {/* Outer Ring: Jobs (Orange) */}
              <circle cx="90" cy="90" r={rJobs} stroke="#201C19" strokeWidth="8" fill="none" />
              <circle
                cx="90"
                cy="90"
                r={rJobs}
                stroke="#FF6A1A"
                strokeWidth="8"
                fill="none"
                strokeLinecap="round"
                strokeDasharray={cJobs}
                strokeDashoffset={cJobs * (1 - (ringsData.isLoaded ? ringsData.jobsPct : 0))}
                style={{ transition: "stroke-dashoffset 0.6s ease" }}
              />

              {/* Middle Ring: Money (Green) */}
              <circle cx="90" cy="90" r={rMoney} stroke="#201C19" strokeWidth="8" fill="none" />
              <circle
                cx="90"
                cy="90"
                r={rMoney}
                stroke="#3DD68C"
                strokeWidth="8"
                fill="none"
                strokeLinecap="round"
                strokeDasharray={cMoney}
                strokeDashoffset={cMoney * (1 - (ringsData.isLoaded ? ringsData.moneyPct : 0))}
                style={{ transition: "stroke-dashoffset 0.6s ease" }}
              />

              {/* Inner Ring: Check-ins (Cream) */}
              <circle cx="90" cy="90" r={rCheckins} stroke="#201C19" strokeWidth="8" fill="none" />
              <circle
                cx="90"
                cy="90"
                r={rCheckins}
                stroke="#F2E8DC"
                strokeWidth="8"
                fill="none"
                strokeLinecap="round"
                strokeDasharray={cCheckins}
                strokeDashoffset={cCheckins * (1 - (ringsData.isLoaded ? ringsData.checkinsPct : 0))}
                style={{ transition: "stroke-dashoffset 0.6s ease" }}
              />
            </svg>

            {/* Centre of the ring */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
              <span className="font-heading font-bold text-2xl sm:text-3xl leading-none text-white tabular-nums">
                {rows === null ? "—" : totalTodo === 0 ? "All" : totalTodo}
              </span>
              <span className="text-[10px] text-[#9A918A] font-medium mt-0.5 leading-tight">
                {totalTodo === 0 ? "done today" : "left today"}
              </span>
            </div>
          </div>

          {/* Legend to the right */}
          <div className="flex-1 min-w-0 space-y-2.5">
            {/* Jobs Row */}
            <div>
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="flex items-center gap-2 text-white truncate">
                  <span className="size-2 rounded-full bg-[#FF6A1A] shrink-0" /> Jobs done
                </span>
                <span className="font-bold text-white tabular-nums shrink-0 ml-1">
                  {ringsData.isLoaded ? `${ringsData.jobsDone} / ${ringsData.jobsTotal}` : "—"}
                </span>
              </div>
              {showRingExplanations && (
                <p className="text-[11px] text-[#9A918A] pl-4 mt-0.5 leading-tight">
                  Calls and check-ins you finished today
                </p>
              )}
            </div>

            {/* Money Row */}
            <div>
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="flex items-center gap-2 text-white truncate">
                  <span className="size-2 rounded-full bg-[#3DD68C] shrink-0" /> Money in
                </span>
                <span className="font-bold text-white tabular-nums shrink-0 ml-1">
                  {ringsData.isLoaded ? `${Math.round(ringsData.moneyPct * 100)}%` : "—"}
                </span>
              </div>
              {showRingExplanations && (
                <p className="text-[11px] text-[#9A918A] pl-4 mt-0.5 leading-tight">
                  Share of fees already paid
                </p>
              )}
            </div>

            {/* Check-ins Row */}
            <div>
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="flex items-center gap-2 text-white truncate">
                  <span className="size-2 rounded-full bg-[#F2E8DC] shrink-0" /> Check-ins
                </span>
                <span className="font-bold text-white tabular-nums shrink-0 ml-1">
                  {ringsData.isLoaded ? `${ringsData.checkinsReviewed} / ${ringsData.checkinsTotal}` : "—"}
                </span>
              </div>
              {showRingExplanations && (
                <p className="text-[11px] text-[#9A918A] pl-4 mt-0.5 leading-tight">
                  Client updates you reviewed today
                </p>
              )}
            </div>
          </div>
        </div>

        {/* CoachPushCard */}
        <CoachPushCard />

        {/* D) QUICK ACTIONS */}
        <div className="grid grid-cols-4 gap-2 pt-1">
          {/* Add Client */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              aria-label="Add client"
              className="w-[58px] h-[58px] rounded-full bg-[#FF6A1A] text-black flex items-center justify-center cursor-pointer shadow-[0_4px_16px_rgba(255,106,26,0.3)] hover:opacity-95 active:scale-95 transition-transform"
            >
              <Plus className="w-6 h-6 stroke-[2.5]" />
            </button>
            <span className="text-[11px] font-medium text-[#B8B0A9] text-center truncate w-full">
              Add client
            </span>
          </div>

          {/* Messages */}
          <div className="flex flex-col items-center gap-1.5">
            <div className="relative">
              <Link
                href="/messages"
                prefetch
                aria-label="Messages"
                className="w-[58px] h-[58px] rounded-full bg-[#201C19] text-white flex items-center justify-center cursor-pointer hover:bg-white/10 active:scale-95 transition-all"
              >
                <MessageCircle className="w-5 h-5 text-white" />
              </Link>
              {unreadMsgs > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-[#25D366] text-black font-bold text-[10px] tabular-nums pointer-events-none">
                  {unreadMsgs}
                </span>
              )}
            </div>
            <span className="text-[11px] font-medium text-[#B8B0A9] text-center truncate w-full">
              Messages
            </span>
          </div>

          {/* Any Number */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsMessageAnyOpen(true)}
              aria-label="Message any number"
              className="w-[58px] h-[58px] rounded-full bg-[#201C19] text-white flex items-center justify-center cursor-pointer hover:bg-white/10 active:scale-95 transition-all"
            >
              <Send className="w-5 h-5 text-white" />
            </button>
            <span className="text-[11px] font-medium text-[#B8B0A9] text-center truncate w-full">
              Any number
            </span>
          </div>

          {/* Pay link */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsPayLinkOpen(true)}
              aria-label="Payment link for a new client"
              className="w-[58px] h-[58px] rounded-full bg-[#201C19] text-white flex items-center justify-center cursor-pointer hover:bg-white/10 active:scale-95 transition-all"
            >
              <IndianRupee className="w-5 h-5 text-white" />
            </button>
            <span className="text-[11px] font-medium text-[#B8B0A9] text-center truncate w-full">
              Pay link
            </span>
          </div>
        </div>

        {/* E) MONEY CARD */}
        <div className="bg-[#171412] rounded-[22px] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Money</h2>
            <button
              type="button"
              onClick={() => setOpenSheetTile("payments")}
              className="text-xs font-semibold text-[#FF6A1A] hover:underline cursor-pointer min-h-[44px] flex items-center"
            >
              See all
            </button>
          </div>

          <div className="flex items-baseline justify-between gap-3">
            <div>
              <p className="text-xs text-[#9A918A] font-medium">Collected</p>
              <p className="font-heading font-bold text-2xl text-[#3DD68C] tabular-nums mt-0.5">
                ₹{moneyCollected.toLocaleString("en-IN")}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[#9A918A] font-medium">Still to come</p>
              <p className="font-heading font-bold text-xl text-[#B8B0A9] tabular-nums mt-0.5">
                ₹{paymentSummary.totalAmount.toLocaleString("en-IN")}
              </p>
            </div>
          </div>

          {/* 12px split bar */}
          <div className="h-3 rounded-full bg-[#201C19] overflow-hidden flex">
            {moneyBarTotal > 0 ? (
              <>
                <div style={{ width: `${pctPaid}%` }} className="bg-[#3DD68C] h-full transition-all" />
                <div style={{ width: `${pctLate}%` }} className="bg-[#FF5A4E] h-full transition-all" />
                <div style={{ width: `${pctComing}%` }} className="bg-[#F5B544] h-full transition-all" />
              </>
            ) : null}
          </div>

          {/* Legend under the bar */}
          <div className="flex items-center justify-between text-xs text-[#B8B0A9] font-medium">
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[#3DD68C]" /> Paid
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[#FF5A4E]" /> Late ₹{moneyOverdue.toLocaleString("en-IN")}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[#F5B544]" /> Coming ₹{moneyComing.toLocaleString("en-IN")}
            </span>
          </div>

          {/* ONE row for the most-late unpaid client */}
          {mostLatePayment && (
            <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[#201C19] flex items-center justify-center text-xs font-semibold text-[#B8B0A9] shrink-0">
                  {getInitials(mostLatePayment.row.name)}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate leading-tight">
                    {mostLatePayment.row.name}
                  </p>
                  <p className="text-xs text-[#FF5A4E] font-medium mt-0.5 tabular-nums">
                    ₹{mostLatePayment.amount.toLocaleString("en-IN")} · late {mostLatePayment.daysLate} day{mostLatePayment.daysLate === 1 ? "" : "s"}
                  </p>
                </div>
              </div>

              {(() => {
                const wa = waLink(mostLatePayment.row.phone, mostLatePayment.row.waText)
                const isSent = sentRemindIds.has(mostLatePayment.row.id)
                return wa ? (
                  <a
                    href={wa}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setSentRemindIds((prev) => new Set(prev).add(mostLatePayment.row.id))}
                    className="h-9 px-3.5 rounded-full bg-[#25D366] text-black font-bold text-xs flex items-center justify-center shrink-0 cursor-pointer min-h-[44px]"
                  >
                    {isSent ? "Sent ✓" : "Remind"}
                  </a>
                ) : (
                  <span className="text-xs text-[#9A918A]">No number</span>
                )
              })()}
            </div>
          )}
        </div>

        {/* F) "NEEDS YOU TODAY" TILES */}
        <div>
          <h2 className="text-base font-semibold text-white mb-3">Needs you today</h2>
          {rows === null ? (
            <div className="grid grid-cols-2 gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="animate-pulse rounded-[22px] bg-[#171412] h-28" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {TILE_ORDER.map((k) => {
                const n = counts[k]
                const isFollowups = k === "followups"
                const isCheckins = k === "checkins"

                const fpDone = followupsDoneToday ?? 0
                const fpTotal = fpDone + counts.followups
                const fpPct = fpTotal > 0 ? (fpDone / fpTotal) * 100 : 0

                const ciDone = checkinsReviewedToday ?? 0
                const ciTotal = ciDone + counts.checkins
                const ciPct = ciTotal > 0 ? (ciDone / ciTotal) * 100 : 0

                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setOpenSheetTile(k)}
                    className={`text-left rounded-[22px] p-4 min-h-[114px] bg-[#171412] flex flex-col justify-between transition-opacity cursor-pointer ${
                      n === 0 ? "opacity-60" : "opacity-100"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <p className="font-heading font-bold text-3xl leading-none text-white tabular-nums">
                        {n}
                      </p>
                      {k === "payments" && paymentSummary.overdueCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FF5A4E]/20 text-[#FF5A4E] uppercase tracking-wide">
                          {paymentSummary.overdueCount} LATE
                        </span>
                      ) : n === 0 ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#3DD68C]/20 text-[#3DD68C] uppercase tracking-wide">
                          DONE
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-2">
                      <p className="text-sm font-semibold text-white leading-tight">
                        {TILE_LABELS[k]}
                      </p>
                      <p className="text-xs text-[#9A918A] mt-0.5 leading-snug">
                        {TILE_HELPERS[k]}
                      </p>

                      {isFollowups && (
                        <div className="h-1.5 w-full bg-[#201C19] rounded-full overflow-hidden mt-2.5">
                          <div style={{ width: `${fpPct}%` }} className="h-full bg-[#FF6A1A] rounded-full transition-all" />
                        </div>
                      )}

                      {isCheckins && (
                        <div className="h-1.5 w-full bg-[#201C19] rounded-full overflow-hidden mt-2.5">
                          <div style={{ width: `${ciPct}%` }} className="h-full bg-[#F2E8DC] rounded-full transition-all" />
                        </div>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* H) "YOUR WEEK" CARD */}
        {weekStats && (
          <div className="bg-[#171412] rounded-[22px] p-5 space-y-4">
            <h2 className="text-base font-semibold text-white">Your week</h2>
            <div className="flex items-end justify-between gap-2 h-20 pt-2 px-1">
              {(() => {
                const maxJobs = Math.max(...weekStats.map((d) => d.jobs), 1)
                return weekStats.map((d) => {
                  const barH = d.jobs > 0 ? Math.max(Math.round((d.jobs / maxJobs) * 48), 8) : 4
                  return (
                    <div key={d.dateStr} className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full">
                      {d.jobs > 0 && (
                        <span className="text-[10px] text-[#B8B0A9] font-medium tabular-nums leading-none">
                          {d.jobs}
                        </span>
                      )}
                      <div
                        style={{ height: `${barH}px` }}
                        className={`w-full max-w-[24px] rounded-full transition-all ${
                          d.isToday ? "bg-[#FF6A1A]" : "bg-[#3A2A1F]"
                        }`}
                      />
                      <span
                        className={`text-[11px] font-medium leading-none ${
                          d.isToday ? "text-[#FF6A1A] font-bold" : "text-[#9A918A]"
                        }`}
                      >
                        {d.label}
                      </span>
                    </div>
                  )
                })
              })()}
            </div>

            {/* WhatsApp stats row */}
            <div className="pt-2 border-t border-white/5">
              {reminderStats.failed > 0 ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowFailedLogs((prev) => !prev)}
                    className="text-xs text-[#FF5A4E] font-medium flex items-center justify-between w-full cursor-pointer py-1"
                  >
                    <span>
                      WhatsApp today · {reminderStats.delivered} delivered · {reminderStats.read} read · {reminderStats.failed} failed
                    </span>
                    <span className="text-[11px] underline">
                      {showFailedLogs ? "Hide" : "View failed"}
                    </span>
                  </button>
                  {showFailedLogs && todayFailedLogs.length > 0 && (
                    <div className="rounded-xl bg-[#FF5A4E]/10 p-3 space-y-1.5 mt-2">
                      {todayFailedLogs.map((fl) => (
                        <p key={fl.id} className="text-xs text-[#FF5A4E] leading-snug">
                          • {fl.reminder_type.includes("coach_summary") ? "Morning 9:15 summary" : fl.phone || "Reminder"}: {fl.error || "Delivery failed"}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#9A918A] font-medium py-1">
                  WhatsApp today · {reminderStats.delivered} delivered · {reminderStats.read} read · {reminderStats.failed} failed
                </p>
              )}
            </div>
          </div>
        )}

        {/* I) LINKS */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={() => setIsBroadcastOpen(true)}
            className="w-full h-13 rounded-2xl bg-[#201C19] hover:bg-white/10 text-[#25D366] font-semibold text-sm px-4 flex items-center justify-between cursor-pointer min-h-[44px] transition-colors"
          >
            <span>Broadcast message on WhatsApp</span>
            <MessageCircle className="w-5 h-5 shrink-0" />
          </button>
          {[
            { href: "/checkins", label: "All check-ins" },
            { href: "/submissions", label: "Questionnaires, forms & enquiries" },
            { href: "/coach/schedule", label: "Call bookings" },
          ].map((l) => (
            <Link
              key={l.href}
              href={l.href}
              prefetch
              className="w-full h-13 rounded-2xl bg-[#201C19] hover:bg-white/10 text-white font-medium text-sm px-4 flex items-center justify-between cursor-pointer min-h-[44px] transition-colors"
            >
              <span>{l.label}</span>
              <ChevronRight className="w-4 h-4 text-[#9A918A] shrink-0" />
            </Link>
          ))}
        </div>
      </div>

      {/* G) TILE LIST BOTTOM SHEET */}
      <AnimatePresence>
        {openSheetTile && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center"
            onClick={() => setOpenSheetTile(null)}
          >
            {/* Dark backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/75 backdrop-blur-xs cursor-pointer pointer-events-none"
            />

            {/* Sheet modal */}
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
              className="relative z-50 w-full max-w-lg mx-auto max-h-[82vh] rounded-t-[28px] bg-[#171412] flex flex-col shadow-[0_-10px_40px_rgba(0,0,0,0.8)] overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Drag handle */}
              <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mt-3 shrink-0" />

              {/* Sheet header */}
              <div className="p-5 pb-3 flex items-start justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-white leading-tight">
                    {TILE_LABELS[openSheetTile]}
                    {openSheetTile === "payments"
                      ? ` (${counts.payments} · ₹${paymentSummary.totalAmount.toLocaleString("en-IN")})`
                      : ` (${counts[openSheetTile]})`}
                  </h3>
                  <p className="text-xs text-[#9A918A] mt-1 leading-normal">
                    {TILE_INSTRUCTIONS[openSheetTile]}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenSheetTile(null)}
                  aria-label="Close sheet"
                  className="size-9 rounded-full bg-[#201C19] text-[#9A918A] hover:text-white flex items-center justify-center shrink-0 cursor-pointer min-w-[44px] min-h-[44px]"
                >
                  <X className="size-5" />
                </button>
              </div>

              {/* Scrollable list inside sheet */}
              <div className="overflow-y-auto px-5 pb-8 space-y-3 flex-1">
                {visibleSheetRows.length === 0 ? (
                  <p className="text-[#9A918A] text-base py-12 text-center">Nothing waiting. All done ✅</p>
                ) : (
                  visibleSheetRows.map((r) => {
                    const wa = waLink(r.phone, r.waText)
                    return (
                      <div key={r.id} className="rounded-[18px] bg-[#201C19] p-4 text-white">
                        {r.clientId ? (
                          <Link
                            href={`/clients/${r.clientId}`}
                            prefetch={false}
                            className="text-left w-full block cursor-pointer"
                          >
                            <p className="text-base font-semibold leading-tight text-white">{r.name}</p>
                            <p className="text-sm text-[#B8B0A9] mt-1">{r.reason}</p>
                          </Link>
                        ) : (
                          <div className="text-left w-full">
                            <p className="text-base font-semibold leading-tight text-white">{r.name}</p>
                            <p className="text-sm text-[#B8B0A9] mt-1">{r.reason}</p>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2 mt-3.5">
                          {r.tile === "plans" ? (
                            r.clientId ? (
                              <Link
                                href={`/clients/${r.clientId}?tab=plans`}
                                prefetch={false}
                                className="h-12 rounded-xl bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
                              >
                                Open plans
                              </Link>
                            ) : (
                              <div
                                aria-disabled="true"
                                className="h-12 rounded-xl bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 opacity-40 min-h-[44px]"
                              >
                                Open plans
                              </div>
                            )
                          ) : wa ? (
                            <a
                              href={wa}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-12 rounded-xl bg-[#25D366] text-black font-bold text-sm flex items-center justify-center gap-2 min-h-[44px]"
                            >
                              <MessageCircle className="w-5 h-5" /> WhatsApp
                            </a>
                          ) : (
                            <span className="h-12 rounded-xl bg-white/5 text-[#9A918A] text-xs flex items-center justify-center min-h-[44px]">
                              No number
                            </span>
                          )}

                          {r.action.kind === "paid" ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => markPaid(r)}
                              className="h-12 rounded-xl bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer min-h-[44px]"
                            >
                              <Check className="w-5 h-5" /> Paid
                            </button>
                          ) : r.action.kind === "enquiry" ? (
                            <button
                              type="button"
                              onClick={() => doneEnquiry(r)}
                              className="h-12 rounded-xl bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
                            >
                              <Check className="w-5 h-5" /> Done
                            </button>
                          ) : r.action.kind === "followup" ? (
                            <button
                              type="button"
                              onClick={() => { setSheetRow(r); setPickingDate(false) }}
                              className={`h-12 rounded-xl ${r.tile === "plans" ? "bg-white/10 text-white" : "bg-[#FF6A1A] text-black"} font-bold text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[44px]`}
                            >
                              <Check className="w-5 h-5" /> Done
                            </button>
                          ) : r.action.kind === "renewal" ? (
                            r.clientId ? (
                              <Link
                                href={`/clients/${r.clientId}?renew=true`}
                                prefetch={false}
                                className="h-12 rounded-xl bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
                              >
                                Renew
                              </Link>
                            ) : (
                              <div
                                aria-disabled="true"
                                className="h-12 rounded-xl bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-2 opacity-40 min-h-[44px]"
                              >
                                Renew
                              </div>
                            )
                          ) : (
                            r.clientId ? (
                              <Link
                                href={`/clients/${r.clientId}`}
                                prefetch={false}
                                className="h-12 rounded-xl bg-white/10 text-white font-bold text-sm flex items-center justify-center cursor-pointer min-h-[44px]"
                              >
                                Open
                              </Link>
                            ) : (
                              <div
                                aria-disabled="true"
                                className="h-12 rounded-xl bg-white/10 text-white font-bold text-sm flex items-center justify-center opacity-40 min-h-[44px]"
                              >
                                Open
                              </div>
                            )
                          )}
                        </div>

                        {r.action.kind === "followup" && (
                          <div className="flex items-center justify-end gap-4 mt-3 pt-2.5 border-t border-white/5">
                            <button
                              type="button"
                              onClick={() => editFollowupNote(r)}
                              className="text-xs text-[#FF6A1A] font-semibold hover:underline cursor-pointer min-h-[44px] flex items-center"
                            >
                              Edit note
                            </button>
                            <button
                              type="button"
                              onClick={() => setDateRow(r)}
                              className="text-xs text-[#FF6A1A] font-semibold hover:underline cursor-pointer min-h-[44px] flex items-center"
                            >
                              Change date
                            </button>
                            <button
                              type="button"
                              onClick={() => removeFollowup(r)}
                              className="text-xs text-[#FF5A4E] font-semibold hover:underline cursor-pointer min-h-[44px] flex items-center"
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Existing Modals and Sheets */}
      <ProfileMenu
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        name={coachName}
        email={coachEmail}
        avatarUrl={coachAvatar}
        role="coach"
        onNameUpdated={setCoachName}
      />
      <AddClientModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onSuccess={load} />
      <BroadcastModal isOpen={isBroadcastOpen} onClose={() => setIsBroadcastOpen(false)} />
      <MessageAnyNumberModal isOpen={isMessageAnyOpen} onClose={() => setIsMessageAnyOpen(false)} onSent={load} />
      <PaymentLinkModal isOpen={isPayLinkOpen} onClose={() => setIsPayLinkOpen(false)} />

      {/* Date picker sheet: z-[70] opens above bottom sheet */}
      {dateRow && (
        <ChangeDateSheet
          title="Move follow-up to"
          subtitle={dateRow.name}
          current={dateRow.action.kind === "followup" && dateRow.action.dueDate ? dateRow.action.dueDate : new Date().toISOString().slice(0, 10)}
          type={dateRow.action.kind === "followup" ? dateRow.action.type : undefined}
          onSave={saveFollowupDate}
          onClose={() => setDateRow(null)}
        />
      )}

      {/* Follow-up result sheet: z-[80] opens above everything */}
      {sheetRow && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/75 backdrop-blur-xs" onClick={() => setSheetRow(null)}>
          <div className="w-full max-w-lg mx-auto rounded-t-[28px] bg-[#171412] p-5 pb-8 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-3" />
            <p className="text-[#9A918A] text-sm">{sheetRow.name}</p>
            <h3 className="font-heading font-bold text-2xl mb-4 text-white">{pickingDate ? "Follow up when?" : "How did it go?"}</h3>
            <div className="grid gap-2.5">
              {pickingDate
                ? AGAIN_CHIPS.map((c) => (
                    <button
                      key={c.days}
                      type="button"
                      disabled={busy}
                      onClick={() => saveFollowupResult("again", c.days)}
                      className="h-14 rounded-2xl bg-[#201C19] hover:bg-white/10 text-white font-semibold text-base cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      {c.label}
                    </button>
                  ))
                : RESULTS.map((r) => (
                    <button
                      key={r.key}
                      type="button"
                      disabled={busy}
                      onClick={() => (r.key === "again" ? setPickingDate(true) : saveFollowupResult(r.key))}
                      className="h-14 rounded-2xl bg-[#201C19] hover:bg-white/10 text-white font-semibold text-base cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      {r.label}
                    </button>
                  ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
