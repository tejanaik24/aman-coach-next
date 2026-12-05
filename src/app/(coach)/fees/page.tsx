"use client"

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import HomeSheet from "@/components/coach/HomeSheet"
import { IndianRupee, Download, QrCode, MessageCircle, Check, ChevronDown, Edit, Trash2, Plus, Settings2, Send } from "lucide-react"
import { format, differenceInCalendarDays } from "date-fns"
import toast from "react-hot-toast"
import { createClient } from "@/lib/supabase/client"
import { generatePaymentReceiptPdf, generateUpiPaymentUrl, markInvoicePaid, DEFAULT_UPI_ID, type Invoice } from "@/lib/payments"
import { COACH_UPI_ID, COACH_BANK } from "@/lib/upi"
import { paidSoFar, amountDue } from "@/lib/fee-math"
import { mapFeeToBill, buildSharedBillWaText, type MappedBill } from "@/lib/bill-validation"
import { waLink } from "@/lib/quick-manage"
import PaymentModal from "@/components/coach/PaymentModal"
import { PACKAGES } from "@/lib/package-goal"
import type { Fee } from "@/types"
import { cacheGet, cacheSet } from "@/lib/page-cache"

interface ClientSummaryRow {
  id: string
  user_id: string | null
  member_number: number | null
  package_name: string | null
  start_date: string | null
  end_date: string | null
  fee_amount: number | null
}

interface ProfileSummaryRow {
  id: string
  name: string | null
  phone: string | null
  avatar_url: string | null
}

type FeeWithClient = MappedBill

type FilterKey = "pending" | "late" | "soon" | "paid" | "all"

function isLate(f: FeeWithClient): boolean {
  return amountDue(f) > 0 && differenceInCalendarDays(new Date(f.dueDate + "T00:00:00"), new Date()) < 0
}

function Stat({ label, value, count, tone }: { label: string; value: number; count?: number; tone: "green" | "red" | "white" | "amber" }) {
  const toneClass = tone === "green" ? "text-[#3DD68C]" : tone === "red" ? "text-[#FF5A4E]" : tone === "amber" ? "text-[#F5B544]" : "text-white"
  return (
    <div className="p-4 rounded-[22px] bg-[#171412] min-h-[96px] min-w-0 flex flex-col justify-between">
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs font-medium text-[#9A918A] truncate">{label}</span>
        {count !== undefined && (
          <span className="text-xs font-semibold text-[#B8B0A9] tabular-nums shrink-0">{count}</span>
        )}
      </div>
      <span className={`font-heading font-bold text-xl tabular-nums truncate ${toneClass}`}>₹{value.toLocaleString("en-IN")}</span>
    </div>
  )
}

export default function FeesPage() {
  const supabase = createClient()
  type FeesCache = { fees: FeeWithClient[]; clientOptions: { id: string; name: string; packageName?: string | null; startDate?: string | null; endDate?: string | null; feeAmount?: number | null }[]; packageFeesDraft: Record<string, string> }
  const cached = cacheGet<FeesCache>("fees")
  const [fees, setFees] = useState<FeeWithClient[]>(cached?.fees ?? [])
  const [isLoading, setIsLoading] = useState(!cached)

  const [upiModalFee, setUpiModalFee] = useState<FeeWithClient | null>(null)
  const [filter, setFilter] = useState<FilterKey>("pending")
  const [expanded, setExpanded] = useState<string | null>(null)
  const [clientOptions, setClientOptions] = useState<{ id: string; name: string; packageName?: string | null; startDate?: string | null; endDate?: string | null; feeAmount?: number | null }[]>(cached?.clientOptions ?? [])
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [editingFee, setEditingFee] = useState<FeeWithClient | null>(null)
  const [remindingId, setRemindingId] = useState<string | null>(null)
  const [reminderPreview, setReminderPreview] = useState<{ fee: FeeWithClient; text: string; original: string; phone: string } | null>(null)

  // Package fixed fees modal state (#3)
  const [packageFeesModalOpen, setPackageFeesModalOpen] = useState(false)
  const [packageFeesDraft, setPackageFeesDraft] = useState<Record<string, string>>(cached?.packageFeesDraft ?? {})
  const [isSavingPackageFees, setIsSavingPackageFees] = useState(false)

  const fetchData = useCallback(async () => {
    if (!cacheGet("fees")) setIsLoading(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const user = session?.user ?? (await supabase.auth.getUser()).data.user
      if (!user) return
      const coachId = user.id

      const [clientRes, pkgFeesRes, feeRes] = await Promise.all([
        supabase
          .from("clients")
          .select("id, user_id, member_number, package_name, start_date, end_date, fee_amount, profile:profiles!user_id(id, name, phone, avatar_url)")
          .eq("coach_id", coachId),
        supabase
          .from("package_fees")
          .select("package_name, fee_amount"),
        supabase
          .from("fees")
          .select("*")
          .order("due_date", { ascending: true }),
      ])

      const draft: Record<string, string> = {}
      if (pkgFeesRes.data) {
        for (const row of pkgFeesRes.data as { package_name: string; fee_amount: number }[]) {
          draft[row.package_name] = String(row.fee_amount ?? "")
        }
        setPackageFeesDraft(draft)
      }

      type ClientWithNestedProfile = ClientSummaryRow & { profile: ProfileSummaryRow | ProfileSummaryRow[] | null }
      const clients = (clientRes.data || []) as unknown as ClientWithNestedProfile[]
      const clientById = new Map<string, ClientWithNestedProfile>(clients.map((c) => [c.id, c]))

      function resolveProfile(c?: ClientWithNestedProfile): ProfileSummaryRow | undefined {
        if (!c?.profile) return undefined
        return Array.isArray(c.profile) ? c.profile[0] : c.profile
      }

      const feeRows = (feeRes.data || []) as Fee[]
      const mapped: FeeWithClient[] = feeRows
        .filter((f) => clientById.has(f.client_id))
        .map((f) => {
          const client = clientById.get(f.client_id)
          const profile = resolveProfile(client)
          return mapFeeToBill(f, client, profile)
        })
      const options = clients.map((c) => ({
          id: c.id,
          name: resolveProfile(c)?.name ?? "Unknown",
          packageName: c.package_name,
          startDate: c.start_date,
          endDate: c.end_date,
          feeAmount: c.fee_amount,
        }))
      if (!feeRes.error && !clientRes.error) cacheSet("fees", { fees: mapped, clientOptions: options, packageFeesDraft: draft })
      setFees(mapped)
      setClientOptions(options)
    } catch {
      toast.error("Failed to load fees")
    } finally {
      setIsLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    fetchData()
    fetch("/api/payments/razorpay/reconcile", { method: "POST" })
      .then((res) => res.json())
      .then((data) => {
        if (data?.marked > 0) fetchData()
      })
      .catch(() => {})
  }, [fetchData])

  async function handleSavePackageFees() {
    setIsSavingPackageFees(true)
    try {
      const rowsToUpsert = PACKAGES.map((p) => ({
        package_name: p.name,
        fee_amount: Math.max(Number(packageFeesDraft[p.name] || 0), 0),
        currency: "INR",
        updated_at: new Date().toISOString(),
      })).filter((r) => r.fee_amount > 0)

      if (rowsToUpsert.length > 0) {
        const { error } = await supabase.from("package_fees").upsert(rowsToUpsert, { onConflict: "package_name" })
        if (error) throw error
      }
      toast.success("Package fees saved!")
      setPackageFeesModalOpen(false)
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Error"
      toast.error("Could not save package fees: " + msg)
    } finally {
      setIsSavingPackageFees(false)
    }
  }

  async function handleUndoPaid(f: FeeWithClient) {
    if (!window.confirm("This will set paid amount back to 0. Continue?")) return
    const { error } = await supabase
      .from("fees")
      .update({ status: "pending", paid_date: null, amount_paid: 0 })
      .eq("id", f.id)
    if (error) { toast.error("Could not update fee: " + error.message); return }
    setFees((prev) => prev.map((item) => (item.id === f.id ? { ...item, status: "pending", paidDate: null, amountPaid: 0 } : item)))
    toast.success("Payment reset to pending")
  }

  async function handleDeleteFee(f: FeeWithClient) {
    if (!window.confirm(`Are you sure you want to delete this payment record for ${f.clientName}?`)) return
    const { error } = await supabase.from("fees").delete().eq("id", f.id)
    if (error) { toast.error("Could not delete payment: " + error.message); return }
    setFees((prev) => prev.filter((item) => item.id !== f.id))
    toast.success("Payment deleted")
  }

  async function handleMarkPaid(f: FeeWithClient) {
    const today = new Date().toISOString().split("T")[0]
    const success = await markInvoicePaid(f.id, f.clientName, f.clientPhone, f.amount)
    if (success) {
      toast.success(`Fee for ${f.clientName} marked as paid`)
      setFees((prev) => prev.map((item) => (item.id === f.id ? { ...item, status: "paid", paidDate: today, amountPaid: item.amount } : item)))
    } else {
      toast.error("Failed to mark fee as paid")
    }
  }

  async function handleDownloadReceipt(f: FeeWithClient) {
    const invObj: Invoice = {
      id: f.id,
      clientId: f.clientId,
      invoiceNumber: f.invoiceNumber,
      packageFee: f.packageFee,
      amount: f.amount,
      gstRate: 0,
      gstAmount: 0,
      totalAmount: f.amount,
      upiId: DEFAULT_UPI_ID,
      status: f.status,
      dueDate: f.dueDate,
      clientName: f.clientName,
      clientPhone: f.clientPhone,
      createdAt: f.createdAt,
      memberNumber: f.memberNumber ?? undefined,
      packageName: f.packageName ?? undefined,
      startDate: f.startDate ?? undefined,
      endDate: f.endDate ?? undefined,
      otherCharges: f.otherCharges,
      discount: f.discount,
      rewardPointsRedeemed: f.rewardPointsRedeemed,
      amountPaid: paidSoFar(f),
    }

    const doc = await generatePaymentReceiptPdf(invObj)
    doc.save(`Invoice_${f.invoiceNumber}_${f.clientName.replace(/\s+/g, "_")}.pdf`)
    toast.success("Bill / receipt downloaded!")
  }

  const collected = fees.reduce((t, f) => t + paidSoFar(f), 0)
  const unpaidFees = fees.filter((f) => amountDue(f) > 0)
  const pendingCount = unpaidFees.length
  const pendingTotal = unpaidFees.reduce((t, f) => t + amountDue(f), 0)
  const overdueFees = unpaidFees.filter(isLate)
  const lateCount = overdueFees.length
  const lateTotal = overdueFees.reduce((t, f) => t + amountDue(f), 0)
  const soonFees = unpaidFees.filter((f) => !isLate(f))
  const soonCount = soonFees.length
  const soonTotal = soonFees.reduce((t, f) => t + amountDue(f), 0)
  const paidCount = fees.filter((f) => amountDue(f) <= 0).length

  const shown = fees
    .filter((f) =>
      filter === "all"
        ? true
        : filter === "paid"
          ? amountDue(f) <= 0
          : filter === "pending"
            ? amountDue(f) > 0
            : filter === "late"
              ? isLate(f)
              : amountDue(f) > 0 && !isLate(f)
    )
    .sort((x, y) => (filter === "paid" ? y.dueDate.localeCompare(x.dueDate) : x.dueDate.localeCompare(y.dueDate)))

  const filters: { key: FilterKey; label: string }[] = [
    { key: "pending", label: `Pending (${pendingCount} · ₹${pendingTotal.toLocaleString("en-IN")})` },
    { key: "late", label: `Overdue (${lateCount} · ₹${lateTotal.toLocaleString("en-IN")})` },
    { key: "soon", label: `Coming up (${soonCount} · ₹${soonTotal.toLocaleString("en-IN")})` },
    { key: "paid", label: `Paid (${paidCount})` },
    { key: "all", label: `All (${fees.length})` },
  ]

  // Sent from the business WhatsApp number with the bill link (Aman 26 Oct: not from his own number)
  // Tap Remind = show the exact message first; only "Send" sends (Aman 26 Oct: a wrong tap sent one)
  async function previewReminder(f: FeeWithClient) {
    setRemindingId(f.id)
    try {
      const res = await fetch(`/api/coach/fees/${f.id}/remind?preview=1`, { method: "POST" })
      const body = await res.json().catch(() => ({}))
      if (res.ok) setReminderPreview({ fee: f, text: body.text, original: body.text, phone: body.phone })
      else toast.error(body.error || "Could not load the reminder")
    } catch {
      toast.error("Could not load the reminder")
    } finally {
      setRemindingId(null)
    }
  }

  async function sendReminder(f: FeeWithClient) {
    setRemindingId(f.id)
    try {
      // Aman 4 Nov: he can change the wording (e.g. "renew" is wrong for a first payment). Unchanged = approved template.
      const edited = reminderPreview && reminderPreview.text.trim() !== reminderPreview.original.trim() ? reminderPreview.text.trim() : null
      if (reminderPreview && !reminderPreview.text.trim()) { toast.error("Message is empty"); return }
      const res = await fetch(`/api/coach/fees/${f.id}/remind`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(edited ? { text: edited } : {}),
      })
      const body = await res.json().catch(() => ({}))
      if (res.ok) {
        toast.success(`Reminder sent to ${f.clientName}`)
        setReminderPreview(null)
      } else toast.error(body.error || "Could not send the reminder")
    } catch {
      toast.error("Could not send the reminder")
    } finally {
      setRemindingId(null)
    }
  }

  function billWhatsAppText(f: FeeWithClient): string {
    return buildSharedBillWaText({
      clientName: f.clientName,
      invoiceNumber: f.invoiceNumber,
      packageName: f.packageName,
      amount: f.amount,
      amountPaid: paidSoFar(f),
      balanceDue: amountDue(f),
      dueDate: f.dueDate,
      token: f.token,
      emiNo: f.emiNo,
      emiTotal: f.emiTotal,
    })
  }

  return (
    <div className="min-h-screen bg-[#0E0C0B] text-white overflow-x-hidden">
      <div className="px-5 pt-8 pb-44 max-w-lg mx-auto space-y-5">
        <div className="space-y-3">
          <h1 className="text-2xl font-semibold text-white leading-tight">Money</h1>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { setEditingFee(null); setPaymentModalOpen(true) }}
              className="h-11 px-4 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-sm flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
            >
              <Plus className="size-4" /> Add payment
            </button>
            <button
              type="button"
              onClick={() => setPackageFeesModalOpen(true)}
              className="h-11 px-4 rounded-[14px] bg-[#201C19] hover:bg-white/10 text-white font-semibold text-sm flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Settings2 className="size-4 text-[#FF6A1A]" /> Package fees
            </button>
            <Link
              href="/fee-reminders"
              className="h-11 px-4 rounded-[14px] bg-[#201C19] hover:bg-white/10 text-white font-semibold text-sm flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Send className="size-4 text-[#FF6A1A]" /> Fee reminders
            </Link>
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 4 }).map((_, i) => <div key={i} className="rounded-[22px] h-24 animate-pulse bg-[#171412]" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Collected" value={collected} tone="green" />
            <Stat label="Overdue" value={lateTotal} count={lateCount} tone="red" />
            <Stat label="Pending payments" value={pendingTotal} count={pendingCount} tone="white" />
            <Stat label="Coming up" value={soonTotal} count={soonCount} tone="amber" />
          </div>
        )}

        <div className="-mx-5 px-5 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {filters.map((t) => (
            <button
              key={t.key}
              onClick={() => setFilter(t.key)}
              className={`h-11 px-4 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                filter === t.key ? "bg-[#FF6A1A] text-black" : "bg-[#171412] text-[#B8B0A9]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => <div key={i} className="rounded-[22px] h-32 animate-pulse bg-[#171412]" />)}
          </div>
        ) : shown.length === 0 ? (
          <div className="rounded-[22px] bg-[#171412] py-12 flex flex-col items-center gap-3 text-center px-4">
            <IndianRupee className="size-10 text-[#9A918A]" />
            <p className="text-base font-semibold text-white">{filter === "late" ? "No overdue payments 🎉" : "Nothing here"}</p>
            <button
              type="button"
              onClick={() => { setEditingFee(null); setPaymentModalOpen(true) }}
              className="h-11 px-5 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-sm cursor-pointer"
            >
              Add payment
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {shown.map((f) => {
              const late = isLate(f)
              const open = expanded === f.id
              const waBill = waLink(f.clientPhone || null, billWhatsAppText(f))
              const days = differenceInCalendarDays(new Date(f.dueDate + "T00:00:00"), new Date())
              const dueAmt = f.status === "paid" ? f.amount : amountDue(f)
              const paidAmt = paidSoFar(f)
              return (
                <div key={f.id} className="rounded-[22px] bg-[#171412] p-4 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-base font-semibold leading-tight text-white min-w-0 break-words">{f.clientName}</p>
                    <p className="font-heading font-bold text-xl text-white tabular-nums shrink-0 leading-tight">₹{dueAmt.toLocaleString("en-IN")}</p>
                  </div>
                  <div className="flex items-start justify-between gap-3 mt-1">
                    <p className={`text-sm min-w-0 ${late ? "text-[#FF5A4E] font-semibold" : f.status === "paid" ? "text-[#3DD68C] font-medium" : "text-[#B8B0A9]"}`}>
                      {f.status === "paid"
                        ? "Paid"
                        : late
                          ? `Late by ${-days} day${-days === 1 ? "" : "s"} · was due ${format(new Date(f.dueDate + "T00:00:00"), "d MMM")}`
                          : `Due ${format(new Date(f.dueDate + "T00:00:00"), "d MMM")}`}
                    </p>
                    {paidAmt > 0 && f.status !== "paid" && (
                      <p className="text-xs text-[#9A918A] tabular-nums shrink-0">Paid ₹{paidAmt.toLocaleString("en-IN")}</p>
                    )}
                  </div>
                  {f.packageName && (
                    <p className="text-xs text-[#9A918A] mt-1 truncate">{f.packageName}</p>
                  )}
                  {f.emiNo && f.emiTotal && (
                    <span className="inline-block mt-2 px-2.5 py-1 rounded-full bg-[#F5B544]/15 text-[#F5B544] text-[11px] font-semibold">
                      EMI {f.emiNo} of {f.emiTotal}
                    </span>
                  )}
                  {(f.discount > 0 || f.packageFee !== f.amount) && (
                    <p className="text-xs text-[#3DD68C] mt-2 tabular-nums">
                      Package ₹{f.packageFee.toLocaleString("en-IN")} − Discount ₹{f.discount.toLocaleString("en-IN")} = Final ₹{f.amount.toLocaleString("en-IN")}
                    </p>
                  )}

                  {f.status !== "paid" && (
                    <div className="grid grid-cols-2 gap-2 mt-3.5">
                      {f.clientPhone ? (
                        <button
                          type="button"
                          disabled={remindingId === f.id}
                          onClick={() => previewReminder(f)}
                          className="h-12 rounded-[14px] bg-[#25D366] text-black font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <MessageCircle className="size-4" /> {remindingId === f.id && !reminderPreview ? "Loading…" : "Remind"}
                        </button>
                      ) : (
                        <span className="h-12 rounded-[14px] bg-white/5 text-[#9A918A] text-xs flex items-center justify-center">No number</span>
                      )}
                      <button onClick={() => handleMarkPaid(f)} className="h-12 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer">
                        <Check className="size-4" /> Paid
                      </button>
                    </div>
                  )}

                  {/* Send bill on WhatsApp button right on the bill card (#7) */}
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    {waBill ? (
                      <a
                        href={waBill}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-2 rounded-[14px] bg-[#201C19] hover:bg-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 text-center"
                      >
                        <Send className="size-3.5 text-[#25D366] shrink-0" /> Send bill on WhatsApp
                      </a>
                    ) : null}
                    <button
                      onClick={() => handleDownloadReceipt(f)}
                      className={`min-h-[44px] px-2 rounded-[14px] bg-[#201C19] hover:bg-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer ${waBill ? "" : "col-span-2"}`}
                    >
                      <Download className="size-3.5 text-[#FF6A1A] shrink-0" /> Bill / receipt
                    </button>
                  </div>

                  <button onClick={() => setExpanded(open ? null : f.id)} className="mt-1 min-h-[44px] text-[#B8B0A9] text-sm font-medium flex items-center gap-1 cursor-pointer">
                    More <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
                  </button>

                  {open && (
                    <div className="mt-1 flex flex-wrap gap-2">
                      <button onClick={() => setUpiModalFee(f)} className="min-h-[44px] px-4 rounded-[14px] bg-[#201C19] text-sm font-semibold flex items-center gap-2 cursor-pointer">
                        <QrCode className="size-4 text-[#FF6A1A]" /> UPI link
                      </button>
                      <button onClick={() => handleDownloadReceipt(f)} className="min-h-[44px] px-4 rounded-[14px] bg-[#201C19] text-sm font-semibold flex items-center gap-2 cursor-pointer">
                        <Download className="size-4 text-[#FF6A1A]" /> Bill / receipt
                      </button>
                      {waBill && (
                        <a
                          href={waBill}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-4 rounded-[14px] bg-[#201C19] text-sm font-semibold flex items-center gap-2"
                        >
                          <Send className="size-4 text-[#25D366]" /> Send bill on WhatsApp
                        </a>
                      )}
                      <button onClick={() => { setEditingFee(f); setPaymentModalOpen(true) }} className="min-h-[44px] px-4 rounded-[14px] bg-[#201C19] text-sm font-semibold flex items-center gap-2 cursor-pointer">
                        <Edit className="size-4 text-[#FF6A1A]" /> Edit bill
                      </button>
                      {(f.status === "paid" || paidAmt > 0) && (
                        <button onClick={() => handleUndoPaid(f)} className="min-h-[44px] px-4 rounded-[14px] bg-[#201C19] text-sm font-semibold flex items-center gap-2 cursor-pointer">
                          Undo payment
                        </button>
                      )}
                      <button onClick={() => handleDeleteFee(f)} className="min-h-[44px] px-4 rounded-[14px] bg-[#FF5A4E]/15 text-[#FF5A4E] text-sm font-semibold flex items-center gap-2 cursor-pointer">
                        <Trash2 className="size-4 text-[#FF5A4E]" /> Delete
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Package Fixed Fees Modal (#3) */}
      <HomeSheet
        open={packageFeesModalOpen}
        onClose={() => setPackageFeesModalOpen(false)}
        title="Fixed Fee per Package"
        subtitle="Auto-fills when you add a client or payment (you can still override it)."
        footer={
          <button
            type="button"
            onClick={handleSavePackageFees}
            disabled={isSavingPackageFees}
            className="w-full h-12 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-sm cursor-pointer disabled:opacity-50"
          >
            {isSavingPackageFees ? "Saving…" : "Save Package Fees"}
          </button>
        }
      >
        <div className="space-y-2.5">
          {PACKAGES.map((pkg) => (
            <div key={pkg.name} className="flex items-center justify-between gap-3 bg-[#201C19] rounded-[16px] px-3.5 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white break-words">{pkg.name}</p>
                <p className="text-[11px] text-[#9A918A]">{pkg.days} day{pkg.days === 1 ? "" : "s"}</p>
              </div>
              <div className="flex items-center bg-[#0E0C0B] rounded-[12px] px-2.5 h-11 w-28 shrink-0 focus-within:ring-1 focus-within:ring-[#FF6A1A]">
                <span className="text-[#FF6A1A] text-xs font-bold mr-1">₹</span>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="Not set"
                  aria-label={`Fee for ${pkg.name}`}
                  value={packageFeesDraft[pkg.name] ?? ""}
                  onChange={(e) => setPackageFeesDraft((prev) => ({ ...prev, [pkg.name]: e.target.value }))}
                  className="w-full min-w-0 bg-transparent text-sm text-white outline-none tabular-nums"
                />
              </div>
            </div>
          ))}
        </div>
      </HomeSheet>

      {/* UPI Link Modal */}
      <HomeSheet
        open={!!upiModalFee}
        onClose={() => setUpiModalFee(null)}
        title="Bill & Payment Link"
        subtitle={
          upiModalFee ? (
            <>
              Client: {upiModalFee.clientName} | Due: ₹{amountDue(upiModalFee).toLocaleString("en-IN")}
              <br />
              <span className="font-mono text-white">UPI ID: {COACH_UPI_ID}</span>
            </>
          ) : null
        }
      >
        {upiModalFee && (() => {
          const billUrl = upiModalFee.token
            ? `${typeof window !== "undefined" ? window.location.origin : "https://www.amankhuranafitness.com"}/bill/${upiModalFee.token}`
            : `${typeof window !== "undefined" ? window.location.origin : "https://www.amankhuranafitness.com"}/payments`
          return (
            <div className="space-y-3">
              <div className="p-3 bg-[#201C19] rounded-[16px] text-xs font-mono text-[#FF6A1A] break-all select-all">
                {billUrl}
              </div>

              <button
                onClick={() => {
                  navigator.clipboard.writeText(billUrl)
                  toast.success("Bill link copied!")
                }}
                className="w-full h-12 rounded-[14px] bg-[#FF6A1A] text-black text-sm font-bold cursor-pointer"
              >
                Copy Bill Link
              </button>
            </div>
          )
        })()}
      </HomeSheet>

      <HomeSheet
        open={!!reminderPreview}
        onClose={() => setReminderPreview(null)}
        title={reminderPreview ? `Send this to ${reminderPreview.fee.clientName}?` : ""}
        subtitle={reminderPreview ? `From the business WhatsApp number to +${reminderPreview.phone}` : null}
        footer={
          reminderPreview ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setReminderPreview(null)}
                className="h-12 rounded-[14px] bg-[#201C19] text-white font-bold text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={remindingId === reminderPreview.fee.id}
                onClick={() => sendReminder(reminderPreview.fee)}
                className="h-12 rounded-[14px] bg-[#25D366] text-black font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="size-4" /> {remindingId === reminderPreview.fee.id ? "Sending…" : "Send"}
              </button>
            </div>
          ) : null
        }
      >
        {reminderPreview && (
          <>
            <textarea
              value={reminderPreview.text}
              onChange={(e) => setReminderPreview({ ...reminderPreview, text: e.target.value })}
              rows={12}
              aria-label="Reminder message"
              className="w-full text-sm leading-relaxed bg-[#201C19] text-white p-4 rounded-[18px] border border-transparent focus:border-[#FF6A1A] outline-none resize-y"
            />
            <div className="flex items-center justify-between gap-2 mt-2 text-xs text-[#B8B0A9]">
              <span>Tap the message to change any words.</span>
              {reminderPreview.text !== reminderPreview.original && (
                <button
                  type="button"
                  onClick={() => setReminderPreview({ ...reminderPreview, text: reminderPreview.original })}
                  className="text-[#FF6A1A] font-semibold cursor-pointer"
                >
                  Undo changes
                </button>
              )}
            </div>
          </>
        )}
      </HomeSheet>

      <PaymentModal
        isOpen={paymentModalOpen}
        onClose={() => { setPaymentModalOpen(false); setEditingFee(null) }}
        mode={editingFee ? "edit" : "add"}
        clientId={editingFee?.clientId}
        clientOptions={clientOptions}
        initialFee={editingFee}
        onSuccess={fetchData}
      />
    </div>
  )
}
