"use client"

import { useEffect } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { LayoutDashboard, Users, ClipboardList, Wallet } from "lucide-react"

const tabs = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/clients", label: "Clients", icon: Users },
  { href: "/plans", label: "Plans", icon: ClipboardList },
  { href: "/fees", label: "Money", icon: Wallet },
]

export default function CoachBottomNav() {
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    tabs.forEach((t) => router.prefetch(t.href))
    router.prefetch("/submissions")
  }, [router])

  // Hide inside plan maker so only the plan maker bottom bar is active
  if (pathname?.startsWith("/plans/maker")) return null

  return (
    <nav className="fixed bottom-[18px] left-4 right-4 max-w-[398px] mx-auto bg-[rgba(30,26,23,0.94)] backdrop-blur-xl rounded-[33px] px-3 py-2 flex justify-between items-center shadow-[0_8px_32px_rgba(0,0,0,0.5)] z-30 select-none">
      {tabs.map(({ href, label, icon: Icon }) => {
        const isActive = pathname === href || pathname.startsWith(href + "/")
        return (
          <Link
            key={href}
            href={href}
            prefetch={true}
            className="flex-1 relative flex flex-col items-center justify-center py-1.5 text-xs font-semibold focus:outline-none cursor-pointer"
          >
            <span
              className={`relative z-10 flex flex-col items-center gap-1 transition-colors duration-200 ${
                isActive ? "text-[#FF6A1A]" : "text-[#9A918A]"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-medium tracking-tight">{label}</span>
            </span>
          </Link>
        )
      })}
    </nav>
  )
}
