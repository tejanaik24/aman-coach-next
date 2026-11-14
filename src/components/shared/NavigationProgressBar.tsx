"use client"

import { Suspense, useEffect, useState, useRef } from "react"
import { usePathname, useSearchParams } from "next/navigation"

function ProgressBar() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [visible, setVisible] = useState(false)
  const [progress, setProgress] = useState(0)
  const activeRef = useRef(false)
  const hideTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const safetyTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const intervalRef = useRef<NodeJS.Timeout | null>(null)

  const stop = () => {
    if (intervalRef.current) clearInterval(intervalRef.current)
    if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current)
    setProgress(100)
    hideTimeoutRef.current = setTimeout(() => {
      activeRef.current = false
      setVisible(false)
      setProgress(0)
    }, 200)
  }

  // When route changes, complete and hide the progress bar
  useEffect(() => {
    if (activeRef.current) {
      stop()
    }
  }, [pathname, searchParams])

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      // Ignore if prevented or not primary click or modifier keys pressed
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return
      }

      const anchor = (e.target as Element | null)?.closest?.("a")
      if (!anchor) return

      // External or special targets
      if (anchor.target && anchor.target !== "_self") return
      if (anchor.hasAttribute("download")) return

      const href = anchor.getAttribute("href")
      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        href.startsWith("javascript:")
      ) {
        return
      }

      // Must be same origin
      try {
        const dest = new URL(anchor.href, window.location.href)
        if (dest.origin !== window.location.origin) return
        // Do not trigger for same path + search
        if (
          dest.pathname === window.location.pathname &&
          dest.search === window.location.search
        ) {
          return
        }
      } catch {
        return
      }

      // Navigation is starting: show bar immediately within this frame
      if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current)
      if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current)
      if (intervalRef.current) clearInterval(intervalRef.current)

      activeRef.current = true
      setVisible(true)
      setProgress(25)

      // Trickle progress up to 85%
      intervalRef.current = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 85) return prev
          return prev + Math.random() * 8 + 2
        })
      }, 200)

      // Safety auto-hide after 8 s
      safetyTimeoutRef.current = setTimeout(() => {
        activeRef.current = false
        if (intervalRef.current) clearInterval(intervalRef.current)
        setVisible(false)
        setProgress(0)
      }, 8000)
    }

    document.addEventListener("click", handleClick, true)
    return () => {
      document.removeEventListener("click", handleClick, true)
      if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current)
      if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current)
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [])

  if (!visible && progress === 0) return null

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 z-[99999] pointer-events-none h-[2.5px] bg-transparent"
    >
      <div
        className="h-full bg-[#FF6A1A] shadow-[0_0_8px_rgba(255,106,26,0.8)] transition-all ease-out"
        style={{
          width: `${progress}%`,
          transitionDuration: progress === 100 ? "150ms" : "200ms",
          opacity: visible || progress === 100 ? 1 : 0,
        }}
      />
    </div>
  )
}

export default function NavigationProgressBar() {
  return (
    <Suspense fallback={null}>
      <ProgressBar />
    </Suspense>
  )
}
