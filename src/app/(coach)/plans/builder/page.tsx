"use client"

import { useState, useEffect, useCallback, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { motion } from "motion/react"
import { Dumbbell, Apple, Plus, Pencil, Trash2 } from "lucide-react"
import { format } from "date-fns"
import { createClient } from "@/lib/supabase/client"
import toast from "react-hot-toast"
import { useStaggerReveal } from "@/hooks/useStaggerReveal"
import HomeSheet from "@/components/coach/HomeSheet"
import type { Client, WorkoutPlan, NutritionPlan, Profile } from "@/types"

type TabKey = "workout" | "nutrition"

interface WorkoutPlanWithClient extends WorkoutPlan {
  clientName: string
}

interface NutritionPlanWithClient extends NutritionPlan {
  clientName: string
}

interface ClientOption {
  clientId: string
  name: string
}

function PlanSkeleton() {
  return <div className="bg-[#171412] rounded-[22px] h-20 animate-pulse" />
}

const inputClass =
  "w-full bg-[#201C19] focus:ring-1 focus:ring-[#FF6A1A] rounded-[14px] h-14 px-4 text-white outline-none placeholder:text-[#9A918A] text-sm font-medium"

const labelClass = "text-xs font-medium text-[#9A918A] mb-1.5 block"

export default function PlansPage() {
  const router = useRouter()
  const supabase = createClient()

  const [tab, setTab] = useState<TabKey>("workout")
  const [workoutPlans, setWorkoutPlans] = useState<WorkoutPlanWithClient[]>([])
  const [nutritionPlans, setNutritionPlans] = useState<NutritionPlanWithClient[]>([])
  const [clientOptions, setClientOptions] = useState<ClientOption[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [modalType, setModalType] = useState<TabKey>("workout")
  const [editingId, setEditingId] = useState<string | null>(null)

  // Modal form state — shared
  const [selectedClientId, setSelectedClientId] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  // Workout fields
  const [planName, setPlanName] = useState("")
  const [weeks, setWeeks] = useState("12")
  // Nutrition fields
  const [calories, setCalories] = useState("")
  const [protein, setProtein] = useState("")
  const [carbs, setCarbs] = useState("")
  const [fats, setFats] = useState("")

  const listRef = useStaggerReveal<HTMLDivElement>([isLoading, tab])

  const fetchData = useCallback(async () => {
    setIsLoading(true)
    try {
      const { data: userData } = await supabase.auth.getUser()
      if (!userData.user) return

      const coachId = userData.user.id

      const [clientRes, workoutRes, nutritionRes] = await Promise.all([
        supabase.from("clients").select("id, user_id").eq("coach_id", coachId),
        supabase.from("workout_plans").select("*").eq("coach_id", coachId).order("created_at", { ascending: false }),
        supabase.from("nutrition_plans").select("*").eq("coach_id", coachId).order("created_at", { ascending: false }),
      ])

      const clients = (clientRes.data as Pick<Client, "id" | "user_id">[] | null) ?? []
      const userIds = clients.map((c) => c.user_id).filter((uid): uid is string => uid !== null)

      const nameByUserId = new Map<string, string>()
      if (userIds.length > 0) {
        const { data: profileRows } = await supabase.from("profiles").select("id, name").in("id", userIds)
        const profiles = (profileRows as Pick<Profile, "id" | "name">[] | null) ?? []
        for (const p of profiles) nameByUserId.set(p.id, p.name)
      }

      const userIdByClientId = new Map<string, string>()
      for (const c of clients) if (c.user_id) userIdByClientId.set(c.id, c.user_id)

      function resolveClientName(clientId: string): string {
        const uid = userIdByClientId.get(clientId)
        if (!uid) return "Unknown"
        return nameByUserId.get(uid) ?? "Unknown"
      }

      setClientOptions(clients.map((c) => ({ clientId: c.id, name: resolveClientName(c.id) })))

      const wPlans = (workoutRes.data as WorkoutPlan[] | null) ?? []
      setWorkoutPlans(wPlans.map((p) => ({ ...p, clientName: resolveClientName(p.client_id) })))

      const nPlans = (nutritionRes.data as NutritionPlan[] | null) ?? []
      setNutritionPlans(nPlans.map((p) => ({ ...p, clientName: resolveClientName(p.client_id) })))
    } catch {
      toast.error("Failed to load plans")
    } finally {
      setIsLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    fetchData()
    if (typeof window !== "undefined" && window.location.search.includes("modal=workout")) {
      setModalType("workout")
      setSelectedClientId("demo-client-1")
      setClientOptions([
        { clientId: "demo-client-1", name: "Rahul Sharma (Contest Prep)" },
        { clientId: "demo-client-2", name: "Priya Patel (Lifestyle Fat Loss)" },
      ])
      setPlanName("12-Week Lean Hypertrophy & Prep")
      setWeeks("12")
      setIsModalOpen(true)
    }
  }, [fetchData])

  function openModal(type: TabKey) {
    setModalType(type)
    setEditingId(null)
    setSelectedClientId(clientOptions[0]?.clientId ?? "")
    setPlanName("")
    setWeeks("12")
    setCalories("")
    setProtein("")
    setCarbs("")
    setFats("")
    setIsModalOpen(true)
  }

  function openEditWorkout(plan: WorkoutPlanWithClient) {
    setModalType("workout")
    setEditingId(plan.id)
    setSelectedClientId(plan.client_id)
    setPlanName(plan.name)
    setWeeks(String(plan.weeks))
    setIsModalOpen(true)
  }

  function openEditDiet(plan: NutritionPlanWithClient) {
    setModalType("nutrition")
    setEditingId(plan.id)
    setSelectedClientId(plan.client_id)
    setCalories(plan.total_calories?.toString() ?? "")
    setProtein(plan.protein_g?.toString() ?? "")
    setCarbs(plan.carbs_g?.toString() ?? "")
    setFats(plan.fats_g?.toString() ?? "")
    setIsModalOpen(true)
  }

  function closeModal() {
    setIsModalOpen(false)
    setEditingId(null)
  }

  async function deleteWorkoutPlan(plan: WorkoutPlanWithClient) {
    if (!window.confirm(`Delete "${plan.name}" for ${plan.clientName}? This cannot be undone.`)) return
    const { data, error } = await supabase.from("workout_plans").delete().eq("id", plan.id).select("id")
    if (error || !data || data.length !== 1) { toast.error("Could not delete. Try again."); return }
    setWorkoutPlans((prev) => prev.filter((p) => p.id !== plan.id))
    toast.success("Plan deleted")
  }

  async function deleteDietPlan(plan: NutritionPlanWithClient) {
    if (!window.confirm(`Delete diet plan for ${plan.clientName}? This cannot be undone.`)) return
    const { data, error } = await supabase.from("nutrition_plans").delete().eq("id", plan.id).select("id")
    if (error || !data || data.length !== 1) { toast.error("Could not delete. Try again."); return }
    setNutritionPlans((prev) => prev.filter((p) => p.id !== plan.id))
    toast.success("Plan deleted")
  }

  async function handleCreatePlan(e: FormEvent) {
    e.preventDefault()
    if (!editingId && !selectedClientId) { toast.error("Select a client"); return }

    const { data: userData } = await supabase.auth.getUser()
    if (!userData.user) return

    setIsSubmitting(true)
    try {
      if (modalType === "workout") {
        if (!planName.trim()) { toast.error("Enter a plan name"); return }
        const weeksNum = Number(weeks)
        if (!weeksNum || weeksNum < 1 || weeksNum > 52) { toast.error("Weeks must be between 1 and 52"); return }

        if (editingId) {
          const { data: updated, error } = await supabase.from("workout_plans").update({ name: planName.trim(), weeks: weeksNum }).eq("id", editingId).select("id")
          if (error || !updated || updated.length !== 1) { toast.error("Could not save. Try again."); return }
          setWorkoutPlans((prev) => prev.map((p) => (p.id === editingId ? { ...p, name: planName.trim(), weeks: weeksNum } : p)))
          toast.success("Plan saved")
          setIsModalOpen(false)
          setEditingId(null)
          return
        }

        const { data: inserted, error } = await supabase.from("workout_plans").insert({
          client_id: selectedClientId,
          coach_id: userData.user.id,
          name: planName.trim(),
          weeks: weeksNum,
          is_active: true,
          is_template: false,
        }).select("id").single()
        if (error) throw error
        toast.success("Plan created!")
        router.push(`/plans/workout/${inserted.id}`)
      } else {
        const macros = {
          total_calories: calories ? Number(calories) : null,
          protein_g: protein ? Number(protein) : null,
          carbs_g: carbs ? Number(carbs) : null,
          fats_g: fats ? Number(fats) : null,
        }

        if (editingId) {
          const { data: updated, error } = await supabase.from("nutrition_plans").update(macros).eq("id", editingId).select("id")
          if (error || !updated || updated.length !== 1) { toast.error("Could not save. Try again."); return }
          setNutritionPlans((prev) => prev.map((p) => (p.id === editingId ? { ...p, ...macros } : p)))
          toast.success("Plan saved")
          setIsModalOpen(false)
          setEditingId(null)
          return
        }

        const { data: inserted, error } = await supabase.from("nutrition_plans").insert({
          client_id: selectedClientId,
          coach_id: userData.user.id,
          ...macros,
          is_active: true,
        }).select("id").single()
        if (error) throw error
        toast.success("Plan created!")
        router.push(`/plans/nutrition/${inserted.id}`)
      }
    } catch {
      toast.error(editingId ? "Could not save. Try again." : "Failed to create plan")
    } finally {
      setIsSubmitting(false)
    }
  }

  const tabs: { key: TabKey; label: string; icon: typeof Dumbbell }[] = [
    { key: "workout", label: "Workout", icon: Dumbbell },
    { key: "nutrition", label: "Nutrition", icon: Apple },
  ]

  return (
    <div className="relative min-h-screen bg-[#0E0C0B] text-white overflow-x-hidden">
      <div className="px-5 pt-6 space-y-5 pb-44 max-w-lg mx-auto">
      {/* Top banner: the plans photo, kept, with a dark gradient so the title reads */}
      <div className="relative h-[160px] rounded-[22px] overflow-hidden bg-[#171412]">
        <img
          src="/images/backgrounds/ghost-plans.jpg"
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-top"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0E0C0B] via-black/50 to-transparent" />
        <div className="absolute bottom-4 left-5 right-5">
          <h1 className="text-2xl font-semibold text-white leading-tight">Plans Builder</h1>
          <p className="text-sm text-[#B8B0A9] mt-0.5">Make a workout or diet plan for a client</p>
        </div>
      </div>

      {/* Create action cards */}
      <div className="grid grid-cols-2 gap-3">
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={() => openModal("workout")}
          className="relative rounded-[22px] bg-[#171412] p-4 min-h-[120px] flex flex-col justify-between text-left cursor-pointer"
        >
          <Dumbbell className="w-6 h-6 text-[#FF6A1A]" />
          <span className="text-sm font-semibold text-white leading-tight pr-10">Create workout plan</span>
          <div className="absolute bottom-3 right-3 size-9 rounded-full bg-[#FF6A1A] flex items-center justify-center">
            <Plus className="w-5 h-5 text-black" />
          </div>
        </motion.button>
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={() => openModal("nutrition")}
          className="relative rounded-[22px] bg-[#171412] p-4 min-h-[120px] flex flex-col justify-between text-left cursor-pointer"
        >
          <Apple className="w-6 h-6 text-[#FF6A1A]" />
          <span className="text-sm font-semibold text-white leading-tight pr-10">Create diet plan</span>
          <div className="absolute bottom-3 right-3 size-9 rounded-full bg-[#FF6A1A] flex items-center justify-center">
            <Plus className="w-5 h-5 text-black" />
          </div>
        </motion.button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 select-none">
        {tabs.map((t) => {
          const isSelected = tab === t.key
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`h-11 px-5 rounded-full text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                isSelected ? "bg-[#FF6A1A] text-black" : "bg-[#171412] text-[#B8B0A9]"
              }`}
            >
              <t.icon className="size-4" />
              {t.label}
            </button>
          )
        })}
      </div>

      <h2 className="text-base font-semibold text-white">Active Client Plans</h2>

      {/* Content */}
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <PlanSkeleton key={i} />)}
        </div>
      ) : tab === "workout" ? (
        workoutPlans.length === 0 ? (
          <div className="bg-[#171412] rounded-[22px] py-12 flex flex-col items-center gap-3 px-4">
            <Dumbbell className="size-10 text-[#9A918A]" />
            <div className="text-center">
              <p className="text-white font-semibold">No workout plans yet</p>
              <p className="text-sm text-[#9A918A] mt-1">Create one above</p>
            </div>
          </div>
        ) : (
          <div ref={listRef} className="space-y-3">
            {workoutPlans.map((plan) => (
              <motion.div
                key={plan.id}
                whileTap={{ scale: 0.98 }}
                onClick={() => router.push(`/plans/workout/${plan.id}`)}
                className="reveal-item bg-[#171412] rounded-[22px] p-4 cursor-pointer flex items-center gap-3"
              >
                <div className="size-11 rounded-full bg-[#201C19] flex items-center justify-center flex-shrink-0">
                  <span className="text-[#B8B0A9] text-xs font-semibold">{plan.clientName.slice(0, 2).toUpperCase()}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-white font-semibold text-sm truncate">{plan.name}</p>
                  <p className="text-[#9A918A] text-xs mt-0.5 truncate">Assigned: {plan.clientName}</p>
                  <span className={`inline-block mt-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                    plan.is_active ? "bg-[#3DD68C]/15 text-[#3DD68C]" : "bg-white/10 text-[#B8B0A9]"
                  }`}>
                    {plan.is_active ? "Active" : "Inactive"}
                  </span>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => openEditWorkout(plan)}
                    aria-label="Edit plan"
                    className="size-11 rounded-full bg-[#201C19] flex items-center justify-center text-[#B8B0A9] hover:text-[#FF6A1A] cursor-pointer transition-colors"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteWorkoutPlan(plan)}
                    aria-label="Delete plan"
                    className="size-11 rounded-full bg-[#FF5A4E]/15 flex items-center justify-center text-[#FF5A4E] cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            ))}
          </div>
        )
      ) : nutritionPlans.length === 0 ? (
        <div className="bg-[#171412] rounded-[22px] py-12 flex flex-col items-center gap-3 px-4">
          <Apple className="size-10 text-[#9A918A]" />
          <div className="text-center">
            <p className="text-white font-semibold">No diet plans yet</p>
            <p className="text-sm text-[#9A918A] mt-1">Create one above</p>
          </div>
        </div>
      ) : (
        <div ref={listRef} className="space-y-3">
          {nutritionPlans.map((plan) => (
            <motion.div
              key={plan.id}
              whileTap={{ scale: 0.98 }}
              onClick={() => router.push(`/plans/nutrition/${plan.id}`)}
              className="reveal-item bg-[#171412] rounded-[22px] p-4 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-white font-semibold text-sm truncate">{plan.clientName}</p>
                  <span className={`inline-block mt-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                    plan.is_active ? "bg-[#3DD68C]/15 text-[#3DD68C]" : "bg-white/10 text-[#B8B0A9]"
                  }`}>
                    {plan.is_active ? "Active" : "Inactive"}
                  </span>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => openEditDiet(plan)}
                    aria-label="Edit diet plan"
                    className="size-11 rounded-full bg-[#201C19] flex items-center justify-center text-[#B8B0A9] hover:text-[#FF6A1A] cursor-pointer transition-colors"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteDietPlan(plan)}
                    aria-label="Delete diet plan"
                    className="size-11 rounded-full bg-[#FF5A4E]/15 flex items-center justify-center text-[#FF5A4E] cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {plan.total_calories !== null && (
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#FF6A1A]/15 text-[#FF6A1A] tabular-nums">{plan.total_calories} kcal</span>
                )}
                {plan.protein_g !== null && <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#201C19] text-white tabular-nums">P {plan.protein_g}g</span>}
                {plan.carbs_g !== null && <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#201C19] text-white tabular-nums">C {plan.carbs_g}g</span>}
                {plan.fats_g !== null && <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#201C19] text-white tabular-nums">F {plan.fats_g}g</span>}
              </div>
              <p className="text-[#9A918A] text-xs mt-2">{format(new Date(plan.created_at), "d MMM yyyy")}</p>
            </motion.div>
          ))}
        </div>
      )}

      {/* Create Plan Modal */}
      <HomeSheet
        open={isModalOpen}
        onClose={closeModal}
        title={`${editingId ? "Edit" : "Create"} ${modalType === "workout" ? "Workout" : "Diet"} Plan`}
      >
        <form onSubmit={handleCreatePlan} className="space-y-4">
          {!editingId && (
          <div>
            <label className={labelClass}>Client *</label>
            <select
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className={inputClass}
            >
              {clientOptions.length === 0 ? (
                <option value="" disabled>No clients yet</option>
              ) : (
                <>
                  <option value="" disabled>Select client</option>
                  {clientOptions.map((c) => (
                    <option key={c.clientId} value={c.clientId}>{c.name}</option>
                  ))}
                </>
              )}
            </select>
          </div>
          )}

          {modalType === "workout" ? (
            <>
              <div>
                <label className={labelClass}>Plan Name *</label>
                <input type="text" value={planName} onChange={(e) => setPlanName(e.target.value)} placeholder="12-Week Transformation" className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Duration (weeks) *</label>
                <input type="number" inputMode="numeric" value={weeks} onChange={(e) => setWeeks(e.target.value)} min="1" max="52" placeholder="12" className={inputClass} />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className={labelClass}>Daily Calories</label>
                <input type="number" value={calories} onChange={(e) => setCalories(e.target.value)} placeholder="2600" className={inputClass} />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className={labelClass}>Protein (g)</label>
                  <input type="number" value={protein} onChange={(e) => setProtein(e.target.value)} placeholder="180" className={`${inputClass} px-3`} />
                </div>
                <div>
                  <label className={labelClass}>Carbs (g)</label>
                  <input type="number" value={carbs} onChange={(e) => setCarbs(e.target.value)} placeholder="300" className={`${inputClass} px-3`} />
                </div>
                <div>
                  <label className={labelClass}>Fats (g)</label>
                  <input type="number" value={fats} onChange={(e) => setFats(e.target.value)} placeholder="75" className={`${inputClass} px-3`} />
                </div>
              </div>
            </>
          )}

          <motion.button
            type="submit"
            disabled={isSubmitting}
            whileTap={{ scale: 0.97 }}
            className="w-full h-14 rounded-[14px] bg-[#FF6A1A] text-black font-bold text-base flex items-center justify-center gap-2 disabled:opacity-60 mt-2 cursor-pointer"
          >
            {isSubmitting ? (
              <div className="w-5 h-5 border-2 border-black/30 border-t-black rounded-full animate-spin" />
            ) : editingId ? (
              "Save changes"
            ) : (
              "Create Plan"
            )}
          </motion.button>
        </form>
      </HomeSheet>
      </div>
    </div>
  )
}
