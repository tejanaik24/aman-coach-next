"use client"

import { useState, type FormEvent } from "react"
import { motion, AnimatePresence } from "motion/react"
import { X, Trash2, PauseCircle, CheckCircle2 } from "lucide-react"
import toast from "react-hot-toast"
import { useEscapeClose } from "@/components/coach/HomeSheet"
import { PACKAGES, calculateEndDate } from "@/lib/package-goal"
import type { ClientWithProfile } from "@/types"

interface Props {
  isOpen: boolean
  onClose: () => void
  client: ClientWithProfile
  onSuccess: () => void
  onDeleted: () => void
}

const inputClass =
  "w-full bg-[#201C19] rounded-[22px] h-14 px-4 text-white outline-none focus:ring-1 focus:ring-[#FF6A1A] transition-colors placeholder:text-[#555555] text-base"

type ClientStatus = "active" | "paused" | "inactive"

const STATUS_LABELS: Record<ClientStatus, string> = {
  active: "Active",
  paused: "Paused",
  inactive: "Stopped",
}

export default function EditClientSheet({ isOpen, onClose, client, onSuccess, onDeleted }: Props) {
  const [name, setName] = useState(client.profile?.name ?? "")
  const [phone, setPhone] = useState(client.profile?.phone ?? "")
  const [packageName, setPackageName] = useState(client.package_name ?? "")
  const [feeAmount, setFeeAmount] = useState(String(client.fee_amount ?? ""))
  const [feeDueDay, setFeeDueDay] = useState(String(client.fee_due_day ?? "1"))
  const [startDate, setStartDate] = useState(client.start_date ?? new Date().toISOString().split("T")[0])
  const [endDate, setEndDate] = useState(client.end_date ?? "")
  const [notes, setNotes] = useState(client.notes ?? "")
  const [status, setStatus] = useState<ClientStatus>(client.status ?? "active")
  const [emiAllowed, setEmiAllowed] = useState(client.emi_allowed ?? false)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleteInputName, setDeleteInputName] = useState("")
  const [isDeleting, setIsDeleting] = useState(false)

  const handlePackageChange = (pkgName: string) => {
    setPackageName(pkgName)
    const pkg = PACKAGES.find((p) => p.name === pkgName)
    if (pkg && startDate) {
      setEndDate(calculateEndDate(startDate, pkg.days))
    }
  }

  const handleStartDateChange = (val: string) => {
    setStartDate(val)
    const pkg = PACKAGES.find((p) => p.name === packageName)
    if (pkg && val) {
      setEndDate(calculateEndDate(val, pkg.days))
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) { toast.error("Client name is required"); return }
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/coach/clients/${client.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          package_name: packageName,
          fee_amount: feeAmount ? Number(feeAmount) : 0,
          fee_due_day: Number(feeDueDay) || 1,
          start_date: startDate,
          end_date: endDate || null,
          notes: notes.trim(),
          status,
          emi_allowed: emiAllowed,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Could not update client")
        return
      }
      toast.success("Client updated")
      onSuccess()
      onClose()
    } catch {
      toast.error("Could not update client")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleStopClient = async () => {
    if (!window.confirm(`Stop coaching for ${client.profile?.name ?? "this client"}? They will be marked as Stopped and will no longer receive reminders, but all history is kept.`)) {
      return
    }
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/coach/clients/${client.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "inactive" }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Could not stop client")
        return
      }
      toast.success("Client stopped")
      setStatus("inactive")
      onSuccess()
      onClose()
    } catch {
      toast.error("Could not stop client")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDeleteForever = async () => {
    const expectedName = (client.profile?.name ?? "").trim()
    if (deleteInputName.trim().toLowerCase() !== expectedName.toLowerCase()) {
      toast.error("Typed name does not match")
      return
    }
    setIsDeleting(true)
    try {
      const res = await fetch(`/api/coach/clients/${client.id}`, {
        method: "DELETE",
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Could not delete client")
        return
      }
      toast.success("Client deleted forever")
      onDeleted()
    } catch {
      toast.error("Could not delete client")
    } finally {
      setIsDeleting(false)
    }
  }

  useEscapeClose(isOpen && !isSubmitting && !isDeleting, onClose)

  if (!isOpen) return null

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75" onClick={() => { if (!isSubmitting && !isDeleting) onClose() }}>
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          className="w-full max-w-lg max-h-[85vh] bg-[#171412] rounded-t-[28px] flex flex-col overflow-hidden text-white shadow-[0_-10px_40px_rgba(0,0,0,0.8)]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mt-3 shrink-0" />
          {/* Header */}
          <div className="flex items-center justify-between p-5 pb-3 shrink-0">
            <div>
              <h2 className="text-lg font-semibold">Edit Client</h2>
              <p className="text-xs text-[#9A918A] mt-0.5">{client.profile?.name}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="size-11 flex items-center justify-center text-[#9A918A] hover:text-white rounded-full bg-[#201C19] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form */}
          <div className="p-5 overflow-y-auto space-y-4 flex-1">
            <form id="edit-client-form" onSubmit={handleSubmit} className="space-y-4">
              {/* Name */}
              <div>
                <label className="block text-xs font-semibold text-[#9A918A] mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                  required
                />
              </div>

              {/* Phone */}
              <div>
                <label className="block text-xs font-semibold text-[#9A918A] mb-1.5">
                  Phone (WhatsApp)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                  placeholder="e.g. 919815690656"
                  className={inputClass}
                />
                <p className="text-[11px] text-[#9A918A] mt-1">
                  Digits only. If changed, client login will sync automatically.
                </p>
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-semibold text-[#9A918A] mb-1.5">
                  Status
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["active", "paused", "inactive"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStatus(s)}
                      className={`h-12 rounded-[14px] text-xs font-bold cursor-pointer transition-colors ${
                        status === s
                          ? s === "active"
                            ? "bg-[#3DD68C] text-black"
                            : s === "paused"
                              ? "bg-[#F5B544] text-black"
                              : "bg-[#FF5A4E] text-black"
                          : "bg-[#201C19] text-[#B8B0A9]"
                      }`}
                    >
                      {STATUS_LABELS[s]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Package */}
              <div>
                <label className="block text-xs font-semibold text-[#9A918A] mb-1.5">
                  Package
                </label>
                <select
                  value={packageName}
                  onChange={(e) => handlePackageChange(e.target.value)}
                  className={`${inputClass} bg-[#201C19]`}
                >
                  <option value="">Select package…</option>
                  {packageName && !PACKAGES.some((p) => p.name === packageName) && (
                    <option value={packageName}>{packageName}</option>
                  )}
                  {PACKAGES.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Fee */}
              <div>
                <label className="block text-xs font-semibold text-[#9A918A] mb-1.5">
                  Package Fee (₹)
                </label>
                <input
                  type="number"
                  value={feeAmount}
                  onChange={(e) => setFeeAmount(e.target.value)}
                  placeholder="e.g. 15000"
                  className={inputClass}
                />
              </div>

              {/* Start & End Dates */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#9A918A] mb-1.5">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#9A918A] mb-1.5">
                    End Date
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-semibold text-[#9A918A] mb-1.5">
                  Coach Notes
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  placeholder="Private notes about goals, medical history, etc."
                  className="w-full bg-[#201C19] rounded-[22px] p-4 text-white outline-none focus:ring-1 focus:ring-[#FF6A1A] transition-colors placeholder:text-[#9A918A] text-base resize-none"
                />
              </div>
            </form>

            {/* Stop client action */}
            {status !== "inactive" && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleStopClient}
                  disabled={isSubmitting}
                  className="w-full h-12 rounded-[14px] bg-[#201C19] text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <PauseCircle className="w-4 h-4 text-[#F5B544]" /> Stop Client (keep history)
                </button>
              </div>
            )}

            {/* Delete forever section */}
            <div className="pt-2">
              {!showDeleteConfirm ? (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="w-full h-12 rounded-[14px] bg-[#FF5A4E]/15 text-[#FF5A4E] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#FF5A4E]/25 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" /> Delete Forever
                </button>
              ) : (
                <div className="p-4 rounded-[18px] bg-[#FF5A4E]/10 space-y-3">
                  <p className="text-xs text-[#FF5A4E] font-medium">
                    This permanently deletes this client, check-ins, forms, photos, and login. Type{" "}
                    <strong className="text-white underline">{client.profile?.name}</strong> to confirm:
                  </p>
                  <input
                    type="text"
                    value={deleteInputName}
                    onChange={(e) => setDeleteInputName(e.target.value)}
                    placeholder="Type client's name"
                    className="w-full bg-[#201C19] rounded-[14px] h-11 px-3 text-white text-sm outline-none focus:ring-1 focus:ring-[#FF5A4E]"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowDeleteConfirm(false)
                        setDeleteInputName("")
                      }}
                      className="flex-1 min-h-[44px] rounded-[14px] bg-[#201C19] text-sm font-semibold text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteForever}
                      disabled={isDeleting || deleteInputName.trim().toLowerCase() !== (client.profile?.name ?? "").trim().toLowerCase()}
                      className="flex-1 min-h-[44px] rounded-[14px] bg-[#FF5A4E] text-sm font-bold text-black cursor-pointer disabled:opacity-40"
                    >
                      {isDeleting ? "Deleting…" : "Confirm Delete"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer Save Button */}
          <div className="p-5 bg-[#0E0E0E] shrink-0">
            <button
              type="submit"
              form="edit-client-form"
              disabled={isSubmitting}
              className="w-full h-14 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-base flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-5 h-5" />
              {isSubmitting ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
