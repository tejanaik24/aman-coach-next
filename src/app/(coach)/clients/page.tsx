"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import Link from "next/link"
import { Search, Users, Plus, Link as LinkIcon, Send, MessageCircle, CalendarPlus } from "lucide-react"
import { format, differenceInCalendarDays } from "date-fns"
import { createClient } from "@/lib/supabase/client"
import AddClientModal from "@/components/coach/AddClientModal"
import AddFollowupSheet from "@/components/coach/AddFollowupSheet"
import toast from "react-hot-toast"
import { waLink } from "@/lib/quick-manage"
import { cacheGet, cacheSet } from "@/lib/page-cache"
import type { ClientWithProfile } from "@/types"

type FilterTab = "active" | "ending" | "late" | "all"

const ENDING_SOON_DAYS = 14

function CardSkeleton() {
  return <div className="rounded-[22px] h-32 animate-pulse bg-[#171412]" />
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase()
}

export default function ClientsPage() {
  const cached = cacheGet<{ clients: ClientWithProfile[]; lateIds: Set<string> }>("clients")
  const [clients, setClients] = useState<ClientWithProfile[]>(cached?.clients ?? [])
  const [lateIds, setLateIds] = useState<Set<string>>(cached?.lateIds ?? new Set())
  const [isLoading, setIsLoading] = useState(!cached)
  const [search, setSearch] = useState("")
  const [filterTab, setFilterTab] = useState<FilterTab>("active")
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [followupFor, setFollowupFor] = useState<{ id: string; name: string; phone: string | null } | null>(null)

  const fetchClients = useCallback(async () => {
    if (!cacheGet("clients")) setIsLoading(true)
    const supabase = createClient()
    const { data: { session } } = await supabase.auth.getSession()
    const user = session?.user ?? (await supabase.auth.getUser()).data.user
    if (!user) { setIsLoading(false); return }

    const today = format(new Date(), "yyyy-MM-dd")
    const [clientsRes, feesRes] = await Promise.all([
      supabase
        .from("clients")
        .select("id, status, package_name, start_date, end_date, profile:profiles!user_id(name, phone, avatar_url)")
        .eq("coach_id", user.id)
        .order("created_at", { ascending: false }),
      supabase.from("fees").select("client_id").in("status", ["pending", "overdue"]).lt("due_date", today),
    ])

    if (clientsRes.error) console.error("fetchClients failed:", clientsRes.error.message)
    const nextClients = (clientsRes.data ?? []) as unknown as ClientWithProfile[]
    const nextLate = new Set<string>((feesRes.data ?? []).map((f: { client_id: string }) => f.client_id))
    if (!clientsRes.error) cacheSet("clients", { clients: nextClients, lateIds: nextLate })
    setClients(nextClients)
    setLateIds(nextLate)
    setIsLoading(false)
  }, [])

  useEffect(() => {
    fetchClients()
  }, [fetchClients])

  const endsInDays = (c: ClientWithProfile) =>
    c.end_date ? differenceInCalendarDays(new Date(c.end_date + "T00:00:00"), new Date()) : null

  const filtered = useMemo(
    () =>
      clients.filter((c) => {
        const q = search.trim().toLowerCase()
        const matchesSearch =
          !q || (c.profile?.name ?? "").toLowerCase().includes(q) || (c.package_name ?? "").toLowerCase().includes(q)
        const d = endsInDays(c)
        const matchesFilter =
          filterTab === "all" ||
          (filterTab === "active" && c.status === "active") ||
          (filterTab === "ending" && c.status === "active" && d !== null && d <= ENDING_SOON_DAYS) ||
          (filterTab === "late" && lateIds.has(c.id))
        return matchesSearch && matchesFilter
      }),
    [clients, search, filterTab, lateIds]
  )

  const tabs: { key: FilterTab; label: string }[] = [
    { key: "active", label: "Active" },
    { key: "ending", label: "Ending soon" },
    { key: "late", label: "Payment late" },
    { key: "all", label: "All" },
  ]

  return (
    <div className="min-h-screen bg-[#0E0C0B] text-white overflow-x-hidden">
      <div className="px-5 pt-8 pb-44 max-w-lg mx-auto flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-2xl font-semibold text-white leading-tight">Clients</h1>
            {!isLoading && (
              <span className="text-xs font-bold text-[#B8B0A9] bg-[#171412] px-2.5 py-1 rounded-full tabular-nums">{clients.length}</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            aria-label="Add client"
            className="h-11 px-4 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-sm flex items-center gap-1.5 cursor-pointer shrink-0 active:scale-95 transition-transform"
          >
            <Plus className="w-4 h-4" /> Add client
          </button>
        </div>

        {/* Search */}
        <div className="relative">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or plan"
            aria-label="Search clients"
            className="w-full h-12 bg-[#171412] focus:ring-1 focus:ring-[#FF6A1A] rounded-[16px] pl-12 pr-5 text-base text-white placeholder:text-[#9A918A] outline-none"
          />
          <Search className="w-5 h-5 text-[#9A918A] absolute left-4 top-1/2 -translate-y-1/2" />
        </div>

        {/* Filters */}
        <div className="-mx-5 px-5 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setFilterTab(t.key)}
              className={`h-11 px-4 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                filterTab === t.key ? "bg-[#FF6A1A] text-black" : "bg-[#171412] text-[#B8B0A9]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Client list */}
        {isLoading ? (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-[22px] bg-[#171412] py-12 flex flex-col items-center gap-3 text-center px-4">
            <Users className="size-10 text-[#9A918A]" />
            <p className="text-base font-semibold text-white">{search || filterTab !== "all" ? "No clients here" : "No clients yet"}</p>
            <p className="text-[#9A918A] text-sm">
              {search || filterTab !== "all" ? "Try another filter" : "Tap Add client to start"}
            </p>
            {!search && filterTab === "all" && (
              <button
                type="button"
                onClick={() => setIsModalOpen(true)}
                className="h-11 px-5 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-sm cursor-pointer"
              >
                Add client
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((c) => {
              const name = c.profile?.name ?? "Unknown"
              const d = endsInDays(c)
              const wa = waLink(c.profile?.phone ?? null, `Dear ${name.trim()}, `)
              const late = lateIds.has(c.id)
              const statusChip =
                c.status === "active"
                  ? { label: "Active", cls: "bg-[#3DD68C]/15 text-[#3DD68C]" }
                  : c.status === "paused"
                    ? { label: "Paused", cls: "bg-[#F5B544]/15 text-[#F5B544]" }
                    : { label: "Stopped", cls: "bg-white/10 text-[#B8B0A9]" }
              return (
                <div key={c.id} className="rounded-[22px] bg-[#171412] p-4 min-w-0">
                  {/* Link (not router.push) so Next prefetches the page shell when the card scrolls into view: tap opens at once */}
                  <Link
                    href={`/clients/${c.id}`}
                    className="text-left w-full cursor-pointer flex items-start gap-3"
                  >
                    {c.profile?.avatar_url ? (
                      <img src={c.profile.avatar_url} alt={name} className="size-11 rounded-full object-cover shrink-0" />
                    ) : (
                      <div className="size-11 rounded-full bg-[#201C19] flex items-center justify-center text-sm font-semibold text-[#B8B0A9] shrink-0">
                        {initialsOf(name)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-base font-semibold leading-tight text-white break-words min-w-0">{name}</p>
                        <span className={`shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full ${statusChip.cls}`}>{statusChip.label}</span>
                      </div>
                      <p className="text-[#B8B0A9] text-sm mt-1 break-words">{c.package_name ?? "No package"}</p>
                      {c.end_date && (
                        <p className={`text-sm mt-0.5 ${d !== null && d <= ENDING_SOON_DAYS ? "text-[#F5B544] font-semibold" : "text-[#9A918A]"}`}>
                          Ends {format(new Date(c.end_date + "T00:00:00"), "d MMM yyyy")}
                          {d !== null && d <= ENDING_SOON_DAYS ? (d < 0 ? ` (ended ${-d} days ago)` : d === 0 ? " (today)" : ` (in ${d} days)`) : ""}
                        </p>
                      )}
                      {late && (
                        <span className="inline-block mt-2 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#FF5A4E]/15 text-[#FF5A4E]">Payment late</span>
                      )}
                    </div>
                  </Link>
                  <div className="grid grid-cols-2 gap-2 mt-3">
                    {wa ? (
                      <a
                        href={wa}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-12 rounded-[14px] bg-[#25D366] text-black font-bold text-sm flex items-center justify-center gap-2"
                      >
                        <MessageCircle className="w-5 h-5" /> WhatsApp
                      </a>
                    ) : (
                      <span className="h-12 rounded-[14px] bg-white/5 text-[#9A918A] text-sm flex items-center justify-center">No number</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setFollowupFor({ id: c.id, name, phone: c.profile?.phone ?? null })}
                      className="h-12 rounded-[14px] bg-[#201C19] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CalendarPlus className="w-5 h-5" /> Follow-up
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Lead questionnaire link — kept, moved to the bottom */}
        <div className="rounded-[22px] p-4 flex items-center justify-between gap-3 bg-[#171412] text-white">
          <div className="min-w-0">
            <p className="text-sm font-semibold">Questionnaire for new leads</p>
            <p className="text-xs text-[#9A918A] mt-0.5">Send before payment, before they are a client</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => {
                navigator.clipboard.writeText("https://amankhuranafitness.com/questionnaire")
                toast.success("Link copied")
              }}
              className="size-12 rounded-full bg-[#201C19] text-white flex items-center justify-center cursor-pointer"
              aria-label="Copy link"
            >
              <LinkIcon className="size-5" />
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent("Please fill this quick lifestyle & health questionnaire before we begin: https://amankhuranafitness.com/questionnaire")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="size-12 rounded-full bg-[#FF6A1A] flex items-center justify-center text-black"
              aria-label="Share on WhatsApp"
            >
              <Send className="size-5" />
            </a>
          </div>
        </div>

        <div className="rounded-[22px] p-4 flex items-center justify-between gap-3 bg-[#171412] text-white">
          <div className="min-w-0">
            <p className="text-sm font-semibold">Pregnancy care questionnaire</p>
            <p className="text-xs text-[#9A918A] mt-0.5">For antenatal / postnatal leads</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => {
                navigator.clipboard.writeText("https://amankhuranafitness.com/questionnaire/pregnancy")
                toast.success("Link copied")
              }}
              className="size-12 rounded-full bg-[#201C19] text-white flex items-center justify-center cursor-pointer"
              aria-label="Copy pregnancy questionnaire link"
            >
              <LinkIcon className="size-5" />
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent("Please fill this pregnancy care questionnaire before we begin: https://amankhuranafitness.com/questionnaire/pregnancy")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="size-12 rounded-full bg-[#FF6A1A] flex items-center justify-center text-black"
              aria-label="Share pregnancy questionnaire on WhatsApp"
            >
              <Send className="size-5" />
            </a>
          </div>
        </div>

      </div>

      <AddClientModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onSuccess={fetchClients} />
      {followupFor && (
        <AddFollowupSheet
          isOpen
          onClose={() => setFollowupFor(null)}
          clientId={followupFor.id}
          clientName={followupFor.name}
          clientPhone={followupFor.phone}
        />
      )}
    </div>
  )
}
