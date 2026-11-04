"use client"

import { useState, useEffect } from "react"
import { usePathname } from "next/navigation"
import { motion, AnimatePresence } from "motion/react"
import { X, Smartphone } from "lucide-react"

export default function PwaInstallPrompt() {
  const pathname = usePathname()
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null)
  const [showPrompt, setShowPrompt] = useState(false)

  useEffect(() => {
    // Show prompt if demo parameter is present
    // Register Service Worker first: phone alerts need it even if the install prompt was dismissed
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(err => console.log("SW reg note:", err))
    }

    if (typeof window !== "undefined" && window.location.search.includes("pwa_prompt=1")) {
      setShowPrompt(true)
      return
    }

    // Check if dismissed before
    if (typeof window !== "undefined" && localStorage.getItem("pwa_install_dismissed") === "true") {
      return
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e)
      setShowPrompt(true)
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstall)
    return () => window.removeEventListener("beforeinstallprompt", handleBeforeInstall)
  }, [])

  const handleDismiss = () => {
    setShowPrompt(false)
    if (typeof window !== "undefined") {
      localStorage.setItem("pwa_install_dismissed", "true")
    }
  }

  const handleInstallClick = async () => {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === "accepted") {
      handleDismiss()
    }
    setDeferredPrompt(null)
  }

  if (pathname?.startsWith("/bill") || pathname === "/pay" || pathname?.startsWith("/plans/maker")) return null

  return (
    <AnimatePresence>
      {showPrompt && (
        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 20, opacity: 0 }}
          className="fixed bottom-24 left-4 right-4 max-w-[360px] mx-auto z-40 h-11 px-3.5 bg-[#171412] rounded-full shadow-[0_8px_24px_rgba(0,0,0,0.6)] flex items-center justify-between gap-2 border border-white/5"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="size-4 text-[#FF6A1A] shrink-0" />
            <span className="text-xs font-medium text-white truncate">Install Aman Coach</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={handleInstallClick}
              className="px-2.5 py-1 rounded-full bg-[#FF6A1A] text-black text-[11px] font-bold uppercase tracking-wider hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              Install
            </button>
            <button
              onClick={handleDismiss}
              aria-label="Dismiss PWA prompt"
              className="size-6 rounded-full flex items-center justify-center text-[#9A918A] hover:text-white cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
