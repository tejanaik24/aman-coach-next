"use client"

import { useState, useEffect } from "react"
import { useAuth } from "@/hooks/useAuth"
import { motion, AnimatePresence } from "motion/react"
import { format, addDays } from "date-fns"
import { Calendar, Clock, Phone, Check, XCircle, RefreshCw } from "lucide-react"
import { getCoachBookings, type Booking } from "@/lib/bookings"
import { createClient } from "@/lib/supabase/client"
import toast from "react-hot-toast"

export default function CoachSchedulePage() {
  const { user } = useAuth()
  const supabase = createClient()

  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)
  const [filterDate, setFilterDate] = useState<string>("all")

  useEffect(() => {
    if (!user?.id) return
    loadBookings()
  }, [user?.id])

  async function loadBookings() {
    if (!user?.id) return
    setLoading(true)
    const list = await getCoachBookings(user.id)
    setBookings(list)
    setLoading(false)
  }

  async function handleUpdateStatus(bookingId: string, newStatus: "completed" | "cancelled") {
    const { error } = await supabase.from("bookings").update({ status: newStatus }).eq("id", bookingId)
    if (error) {
      toast.error("Failed to update booking status")
      return
    }
    toast.success(`Booking status updated to ${newStatus}`)
    setBookings(prev => prev.map(b => b.id === bookingId ? { ...b, status: newStatus } : b))
  }

  const filteredBookings = bookings.filter(b => {
    if (filterDate === "all") return true
    return b.bookingDate === filterDate
  })

  return (
    <div className="min-h-screen bg-[#0E0C0B] text-white overflow-x-hidden">
    <div className="px-5 pt-8 pb-44 max-w-lg mx-auto space-y-5">

      {/* Header */}
      <div className="space-y-3">
        <div>
          <h1 className="text-2xl font-semibold text-white leading-tight">Call Schedule &amp; Bookings</h1>
          <p className="text-sm text-[#9A918A] mt-1">Manage 1-on-1 client consultation calls and availability.</p>
        </div>
        <button
          onClick={loadBookings}
          className="min-h-[44px] flex items-center gap-2 px-4 rounded-[14px] bg-[#201C19] text-sm font-semibold text-white hover:bg-white/10 cursor-pointer transition-colors"
        >
          <RefreshCw className="size-4 text-[#FF6A1A]" /> Refresh Schedule
        </button>
      </div>

      {/* Date Filter Bar */}
      <div className="-mx-5 px-5 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          onClick={() => setFilterDate("all")}
          className={`h-11 px-4 rounded-full text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            filterDate === "all" ? "bg-[#FF6A1A] text-black" : "bg-[#171412] text-[#B8B0A9]"
          }`}
        >
          All Dates ({bookings.length})
        </button>
        {Array.from({ length: 7 }).map((_, i) => {
          const d = addDays(new Date(), i)
          const dateStr = format(d, "yyyy-MM-dd")
          const isSelected = filterDate === dateStr
          const count = bookings.filter(b => b.bookingDate === dateStr).length

          return (
            <button
              key={dateStr}
              onClick={() => setFilterDate(dateStr)}
              className={`h-11 px-4 rounded-full text-sm font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                isSelected ? "bg-[#FF6A1A] text-black" : "bg-[#171412] text-[#B8B0A9]"
              }`}
            >
              <span>{format(d, "EEE, d MMM")}</span>
              {count > 0 && (
                <span className={`px-1.5 text-[11px] rounded-full font-bold tabular-nums ${isSelected ? "bg-black/20 text-black" : "bg-[#FF6A1A]/20 text-[#FF6A1A]"}`}>
                  {count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Bookings List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-40 rounded-[22px] bg-[#171412] animate-pulse" />)}
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="rounded-[22px] bg-[#171412] py-12 px-4 text-center space-y-3">
          <Calendar className="size-10 mx-auto text-[#9A918A]" />
          <p className="text-base font-semibold text-white">No call bookings found</p>
          <p className="text-sm text-[#9A918A]">Client call bookings will appear here once booked.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredBookings.map(b => (
            <div
              key={b.id}
              className={`rounded-[22px] bg-[#171412] p-4 space-y-3 min-w-0 ${
                b.status === "confirmed" ? "" : b.status === "completed" ? "opacity-80" : "opacity-60"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize ${
                    b.status === "confirmed"
                      ? "bg-[#FF6A1A]/15 text-[#FF6A1A]"
                      : b.status === "completed"
                      ? "bg-[#3DD68C]/15 text-[#3DD68C]"
                      : "bg-[#FF5A4E]/15 text-[#FF5A4E]"
                  }`}>
                    {b.status}
                  </span>
                  <h3 className="font-semibold text-base text-white mt-2 break-words">{b.clientName}</h3>
                </div>
                <div className="size-11 shrink-0 rounded-full bg-[#201C19] flex items-center justify-center font-semibold text-sm text-[#B8B0A9]">
                  {b.clientName?.charAt(0)}
                </div>
              </div>

              <div className="space-y-2 text-sm text-[#B8B0A9] rounded-[16px] bg-[#201C19] p-3">
                <div className="flex items-center gap-2">
                  <Calendar className="size-4 text-[#FF6A1A] shrink-0" />
                  <span>{format(new Date(b.bookingDate), "EEEE, d MMMM yyyy")}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="size-4 text-[#FF6A1A] shrink-0" />
                  <span className="tabular-nums">{b.startTime} - {b.endTime} IST</span>
                </div>
                {b.clientPhone && (
                  <div className="flex items-center gap-2">
                    <Phone className="size-4 text-[#9A918A] shrink-0" />
                    <span className="tabular-nums">{b.clientPhone}</span>
                  </div>
                )}
                {b.notes && (
                  <div className="mt-2 p-3 rounded-[12px] bg-[#0E0C0B] text-sm text-[#B8B0A9]">
                    <span className="text-xs font-semibold text-[#FF6A1A] block">Client Topic:</span>
                    {b.notes}
                  </div>
                )}
              </div>

              {b.status === "confirmed" && (
                <div className="flex gap-2">
                  <button
                    onClick={() => handleUpdateStatus(b.id, "completed")}
                    className="flex-1 min-h-[48px] rounded-[14px] bg-[#3DD68C] text-black text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="size-4" /> Mark Completed
                  </button>
                  <button
                    onClick={() => handleUpdateStatus(b.id, "cancelled")}
                    className="min-h-[48px] px-4 rounded-[14px] bg-[#FF5A4E]/15 text-[#FF5A4E] text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="size-4" /> Cancel
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
    </div>
  )
}
