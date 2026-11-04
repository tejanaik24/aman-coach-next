"use client"

import { useEffect } from "react"
import { motion, AnimatePresence } from "motion/react"
import { X } from "lucide-react"

/** Escape key closes a sheet. Call it before any early return in the component. */
export function useEscapeClose(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])
}

/** Drag handle + close X for sheets that keep their own shell. Put it first inside the scrolling panel. */
export function SheetTop({ onClose }: { onClose: () => void }) {
  return (
    <>
      <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-3 shrink-0" />
      <div className="sticky top-0 z-10 h-0 flex justify-end">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="size-11 -mt-4 -mr-2 rounded-full bg-[#201C19] text-[#9A918A] hover:text-white flex items-center justify-center cursor-pointer"
        >
          <X className="size-5" />
        </button>
      </div>
    </>
  )
}

/**
 * Bottom sheet in the same look as the Home tile sheet:
 * dark backdrop, drag handle, close X, closes on backdrop tap and Escape,
 * scrolls inside, max height about 85%.
 */
export default function HomeSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  zIndex = 60,
}: {
  open: boolean
  onClose: () => void
  title?: React.ReactNode
  subtitle?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  zIndex?: number
}) {
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 flex items-end justify-center"
          style={{ zIndex }}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/75 pointer-events-none"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 300 }}
            className="relative w-full max-w-lg mx-auto max-h-[85vh] rounded-t-[28px] bg-[#171412] text-white flex flex-col shadow-[0_-10px_40px_rgba(0,0,0,0.8)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mt-3 shrink-0" />
            <div className="p-5 pb-3 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                {title && <h3 className="text-lg font-semibold text-white leading-tight">{title}</h3>}
                {subtitle && <p className="text-xs text-[#9A918A] mt-1 leading-normal">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="size-9 rounded-full bg-[#201C19] text-[#9A918A] hover:text-white flex items-center justify-center shrink-0 cursor-pointer min-w-[44px] min-h-[44px]"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="overflow-y-auto px-5 pb-6 flex-1 min-h-0">{children}</div>
            {footer && <div className="p-4 pt-2 shrink-0 bg-[#171412]">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
