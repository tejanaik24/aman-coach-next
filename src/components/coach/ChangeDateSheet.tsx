"use client"

import { useState } from "react"
import { SheetTop, useEscapeClose } from "@/components/coach/HomeSheet"

interface Props {
  title: string
  subtitle?: string
  current: string // YYYY-MM-DD
  type?: string
  onSave: (date: string) => void | Promise<void>
  onClose: () => void
}

// A real date picker for moving a follow-up. Replaces the old box that asked Aman to type "2026-12-01".
export default function ChangeDateSheet({ title, subtitle, current, type, onSave, onClose }: Props) {
  const [date, setDate] = useState(current)
  const [saving, setSaving] = useState(false)
  useEscapeClose(true, onClose)

  const isClose = (() => {
    if (type !== "checkin" || !date) return false
    const d = new Date(date + "T00:00:00")
    const now = new Date()
    now.setHours(0, 0, 0, 0)
    const diff = Math.round((d.getTime() - now.getTime()) / 86400000)
    return diff <= 2
  })()

  async function save() {
    if (!date || saving) return
    setSaving(true)
    try { await onSave(date) } finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-black/75" onClick={onClose}>
      <div className="w-full max-w-lg mx-auto rounded-t-[28px] bg-[#171412] text-white p-5 pb-8 max-h-[85vh] overflow-y-auto shadow-[0_-10px_40px_rgba(0,0,0,0.8)]" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <SheetTop onClose={onClose} />
        {subtitle && <p className="text-[#9A918A] text-sm">{subtitle}</p>}
        <h3 className="text-xl font-semibold mb-4">{title}</h3>
        <input
          type="date"
          aria-label="New date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="w-full h-14 rounded-[14px] bg-[#201C19] px-4 text-white text-base outline-none focus:ring-1 focus:ring-[#FF6A1A] mb-4"
        />
        {isClose && (
          <p className="text-[#FF6A1A] text-xs mb-3">
            Reminder goes to the client 2 days before. This date is close, so it was sent now.
          </p>
        )}
        <button
          type="button"
          disabled={!date || saving}
          onClick={save}
          className="w-full h-14 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-lg disabled:opacity-60 cursor-pointer"
        >
          {saving ? "Saving…" : "Save date"}
        </button>
      </div>
    </div>
  )
}
