"use client"

import { createContext, useContext, useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"

const CARE_KEY = "ak-care"
const CareContext = createContext<"anpn" | null>(null)

/** "anpn" when the logged-in client is an antenatal / postnatal client, else null. */
export function useCare() {
  return useContext(CareContext)
}

// One lookup for the whole client app. Pregnancy clients get data-care="anpn" (see globals.css).
export default function ClientCareShell({ children }: { children: React.ReactNode }) {
  const [care, setCare] = useState<"anpn" | null>(null)

  useEffect(() => {
    try {
      if (localStorage.getItem(CARE_KEY) === "anpn") setCare("anpn")
    } catch {}
    let cancelled = false
    ;(async () => {
      try {
        const supabase = createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return
        const { data } = await supabase.from("clients").select("client_type").eq("user_id", user.id).maybeSingle()
        if (cancelled) return
        const next = data?.client_type === "antenatal" ? "anpn" : null
        setCare(next)
        try {
          if (next) localStorage.setItem(CARE_KEY, next)
          else localStorage.removeItem(CARE_KEY)
        } catch {}
      } catch {}
    })()
    return () => { cancelled = true }
  }, [])

  return (
    <CareContext.Provider value={care}>
      <div data-care={care ?? undefined}>{children}</div>
    </CareContext.Provider>
  )
}
