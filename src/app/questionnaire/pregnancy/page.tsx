"use client"

import { useEffect, useRef, useState } from "react"
import { CheckCircle2 } from "lucide-react"
import toast from "react-hot-toast"
import { PublicPageShell } from "@/components/shared/PublicPageShell"
import PublicUploadField from "@/components/forms/PublicUploadField"
import {
  isFakePhone,
  isFakeEmail,
  FAKE_PHONE_MESSAGE,
  FAKE_EMAIL_MESSAGE,
} from "@/lib/spam-guard"

// Same questions and SAME field keys as the logged-in pregnancy form (onboarding/antenatal),
// so the coach sees the answers exactly the same way.
type Kind = "text" | "area" | "date" | "time" | "tel" | "email" | "number" | "chips"
interface Q {
  key: string
  label: string
  kind?: Kind
  options?: string[]
  placeholder?: string
  sub?: string
  required?: boolean
}
interface Upload {
  key: string
  label: string
  button: string
  multiple?: boolean
}
interface Section {
  title: string
  questions: Q[]
  uploads?: Upload[]
}

const YES_NO_SOMETIMES = ["Yes", "No", "Sometimes"]

const SECTIONS: Section[] = [
  {
    title: "About You",
    questions: [
      { key: "q1_name", label: "Full Name", required: true, placeholder: "e.g. Ananya Sharma" },
      { key: "q2_email", label: "Email ID", kind: "email", required: true, placeholder: "email@example.com" },
      { key: "q3_phone", label: "Contact Number (WhatsApp)", kind: "tel", required: true, placeholder: "+91 98765 43210" },
      { key: "q4_address", label: "Address", kind: "area", placeholder: "Residence address" },
      { key: "q5_alt_phone", label: "Alternate Contact Number", kind: "tel" },
      { key: "q6_dob", label: "Date of Birth", kind: "date" },
      { key: "q6_age", label: "Age (years)", kind: "number" },
      { key: "q7_height", label: "Height (ft-in)", placeholder: "e.g. 5'5\"" },
    ],
  },
  {
    title: "Your Pregnancy",
    questions: [
      { key: "q8_gestational_weeks", label: "Gestational Age (how many weeks pregnant?)", kind: "number" },
      { key: "q9_lmp", label: "LMP (Last Menstrual Period)", kind: "date" },
      { key: "q10_edd", label: "EDD (Expected Date of Delivery)", kind: "date" },
      { key: "q11_gravidity", label: "Number of Pregnancies (Gravidity)", kind: "number", sub: "Total including the present one" },
      { key: "q12_pregnancy_type", label: "Type of Pregnancy", kind: "chips", options: ["Singleton", "Twin", "Other/Not sure"] },
    ],
  },
  {
    title: "Health",
    questions: [
      { key: "q13_injuries_pain", label: "Any injury, pain, stiffness, tightness or joint mobility problem? Surgery history?", kind: "area", placeholder: "Pelvic girdle pain, lower back tightness..." },
      { key: "q14_health_issues", label: "Any health issues or genetic disorders? Present or past?", kind: "area", placeholder: "Thyroid, gestational diabetes, BP..." },
      { key: "q15_family_history", label: "Family history of diabetes, thyroid, hypertension or hypotension?", kind: "area" },
      { key: "q16_palpitation_dizziness", label: "Any signs of sudden palpitation, dizziness, heaviness in head or shortness of breath?", kind: "chips", options: YES_NO_SOMETIMES },
      { key: "q17_surgical_history", label: "Any surgical history?", kind: "area", placeholder: "Past C-section or abdominal surgery..." },
      { key: "q18_prescribed_drugs", label: "Are you taking any prescribed drugs/medicines? Names/salts?", kind: "area", placeholder: "Folic acid, iron, calcium, progesterone..." },
      { key: "q19_constipation_history", label: "Prone to constipation? Pooping frequency per day/week?", kind: "area" },
      { key: "q20_addictions", label: "Addicted to alcohol, smoking, drugs before or during pregnancy? Frequency & amount.", kind: "area" },
      { key: "q21_urine_color", label: "Average urine colour throughout the day (except early morning)?", kind: "chips", options: ["Clear", "Light Yellow", "Yellow", "Dark Yellow", "Orange"] },
      { key: "q22_sleep_quality", label: "Sleep hours at night & day naps? Sleep quality?", kind: "area" },
    ],
  },
  {
    title: "Menstrual Health (Before Conception)",
    questions: [
      { key: "q23_menstrual_duration", label: "Bleeding duration (days)", placeholder: "e.g. 4-5 days" },
      { key: "q23_menstrual_frequency", label: "Cycle frequency (days)", placeholder: "e.g. 28-30 days" },
      { key: "q23_menstrual_blood_loss", label: "Blood loss amount", placeholder: "Light / Moderate / Heavy" },
      { key: "q23_menstrual_days_1_4", label: "Initial 1-4 days symptoms", placeholder: "Cramps, fatigue..." },
    ],
  },
  {
    title: "Activity & Routine",
    questions: [
      { key: "q24_work_schedule", label: "Working? Sitting or standing job? Hours & timings?", kind: "area" },
      { key: "q25_exercise_history", label: "Do you exercise currently? What type & since when?", kind: "area" },
      { key: "q26_preconception_routine", label: "Workout routine from last 3 months BEFORE conceiving", kind: "area" },
      { key: "q27_steps_daily", label: "How many steps do you walk daily (average)?", kind: "number" },
      { key: "q28_cardio_regular", label: "Cardio regularly? Mins/day or week & type?", kind: "area" },
      { key: "q29_workout_timings", label: "Morning or evening workouts? Tentative time?", kind: "area" },
      { key: "q30_wake_time", label: "Wake up time", kind: "time" },
      { key: "q30_sleep_time", label: "Sleep time", kind: "time" },
      { key: "q31_had_coach", label: "Had a coach/nutritionist before?", kind: "chips", options: ["Yes", "No"] },
    ],
  },
  {
    title: "Supplements",
    questions: [
      { key: "q32_supplements", label: "Supplements currently (or prescribed by gynecologist)? Mention + upload photos.", kind: "area", placeholder: "Folic acid, iron, calcium..." },
    ],
    uploads: [{ key: "q32_supplements_pics", label: "Supplement photos", button: "Add supplement photos", multiple: true }],
  },
  {
    title: "Food Habits",
    questions: [
      { key: "q33_whey_protein", label: "Would you take Whey Protein? (Natural, by-product of milk, safe during pregnancy)", kind: "chips", options: ["Yes", "No", "Not sure/Need more info"] },
      { key: "q34_food_allergies", label: "Food allergies? Food Intolerance Test report?", kind: "area", placeholder: "Lactose, gluten..." },
    ],
    uploads: [{ key: "q34_allergy_reports", label: "Allergy test report", button: "Add report" }],
  },
  {
    title: "Current Daily Diet",
    questions: [
      { key: "q35_diet_morning", label: "Early morning", kind: "area" },
      { key: "q35_diet_bf", label: "Breakfast", kind: "area" },
      { key: "q35_diet_midday", label: "Mid-day", kind: "area" },
      { key: "q35_diet_lunch", label: "Lunch", kind: "area" },
      { key: "q35_diet_eve", label: "Evening", kind: "area" },
      { key: "q35_diet_dinner", label: "Dinner", kind: "area" },
      { key: "q36_water_intake", label: "Water intake (approx. litres per day)", kind: "number" },
    ],
  },
  {
    title: "Likes & Dislikes",
    questions: [
      { key: "q37_food_love", label: "Food items you LOVE?", kind: "area" },
      { key: "q38_food_hate", label: "Food items you HATE?", kind: "area" },
      { key: "q39_nausea_foods", label: "Foods that make you feel more nauseated?", kind: "area" },
      { key: "q40_food_want", label: "Food items you specifically want in your plan?", kind: "area" },
      { key: "q41_seasonal_fruits", label: "Seasonal fruits available? Likes/dislikes?", kind: "area" },
      { key: "q42_palate", label: "Savoury or sweet tooth?", kind: "chips", options: ["Savoury", "Sweet", "Both"] },
      { key: "q43_chocolates", label: "Do you like chocolates?", kind: "chips", options: YES_NO_SOMETIMES },
      { key: "q44_cheat_meal", label: "Favourite cheat/treat meal?" },
      { key: "q45_diet_preference", label: "Vegetarian / Vegan / Non-Vegetarian / Eggetarian?", kind: "chips", options: ["Vegetarian", "Vegan", "Non-Vegetarian", "Eggetarian"] },
      { key: "q46_nonveg_fast_days", label: "Specific days you avoid non-veg for religious reasons?", placeholder: "Tuesdays, Thursdays..." },
      { key: "q47_lactose_intolerant", label: "Lactose intolerant?", kind: "chips", options: ["Yes", "No", "Partially"] },
    ],
  },
  {
    title: "Meal Timings",
    questions: [
      { key: "q48_meal_bf", label: "Breakfast", kind: "time" },
      { key: "q48_meal_midday", label: "Mid-day snack", kind: "time" },
      { key: "q48_meal_lunch", label: "Lunch", kind: "time" },
      { key: "q48_meal_eve", label: "Evening snack", kind: "time" },
      { key: "q48_meal_dinner", label: "Dinner", kind: "time" },
      { key: "q49_overseas_links", label: "Grocery store links / Supplement store / Any other links", kind: "area" },
    ],
  },
  {
    title: "Blood Pressure & Glucose",
    questions: [
      { key: "q50_bp_morning", label: "Resting BP - morning", placeholder: "115/75 mmHg", sub: "Sit relaxed for 2 minutes before checking" },
      { key: "q50_bp_afternoon", label: "Resting BP - afternoon", placeholder: "118/76 mmHg" },
      { key: "q50_bp_night", label: "Resting BP - night", placeholder: "112/72 mmHg" },
      { key: "q51_glucose_fasting", label: "Fasting glucose", placeholder: "85 mg/dL" },
      { key: "q51_glucose_bf", label: "Post breakfast (90-120 mins)", placeholder: "110 mg/dL" },
      { key: "q51_glucose_lunch", label: "Post lunch (90-120 mins)", placeholder: "115 mg/dL" },
      { key: "q51_glucose_eve", label: "Post evening (90-120 mins)", placeholder: "105 mg/dL" },
      { key: "q51_glucose_dinner", label: "Post dinner (90-120 mins)", placeholder: "108 mg/dL" },
      { key: "q53_resting_bpm", label: "Resting Heart Rate (BPM)", kind: "number" },
    ],
    uploads: [{ key: "q52_medical_reports", label: "Blood tests, urine analysis, scan reports", button: "Add reports", multiple: true }],
  },
  {
    title: "Photos",
    questions: [],
    uploads: [
      { key: "q54_front_pic", label: "Present front photo", button: "Add front photo" },
      { key: "q55_back_pic", label: "Present back photo", button: "Add back photo" },
      { key: "q56_left_pic", label: "Present left side photo", button: "Add left side photo" },
      { key: "q57_right_pic", label: "Present right side photo", button: "Add right side photo" },
      { key: "q58_preconception_pics", label: "Pre-conception photos (2-3 months before conceiving)", button: "Add photos", multiple: true },
    ],
  },
  {
    title: "Measurements & Weight History",
    questions: [
      { key: "q59_weight", label: "Present weight (kg)", kind: "number", sub: "Empty stomach, morning" },
      { key: "q60_abdomen", label: "Abdomen at navel (inches)", kind: "number" },
      { key: "q61_waist_pelvic", label: "Waist around pelvic bone (inches)", kind: "number" },
      { key: "q62_hips", label: "Hips (inches)", kind: "number" },
      { key: "q63_preconception_weight", label: "Average weight before conceiving (kg)", kind: "number" },
      { key: "q64_preconception_weight_duration", label: "Since how long have you maintained that weight?", placeholder: "e.g. 2 years" },
      { key: "q65_heaviest_weight", label: "Heaviest weight till date (kg)", kind: "number" },
      { key: "q66_weight_start_trimester1", label: "Weight at start of 1st trimester (kg)", kind: "number" },
      { key: "q67_weight_end_trimester1", label: "Weight by end of 1st trimester (kg)", kind: "number" },
    ],
  },
  {
    title: "Last Few Things",
    questions: [{ key: "q69_additional_notes", label: "Anything else you want to mention?", kind: "area" }],
    uploads: [{ key: "q68_equipment_photos", label: "Home equipment photos", button: "Add equipment photos", multiple: true }],
  },
]

const ALL_KEYS = SECTIONS.flatMap((s) => s.questions.map((q) => q.key))
const REQUIRED = SECTIONS.flatMap((s) => s.questions).filter((q) => q.required).map((q) => q.key)
const BLANK: Record<string, string> = Object.fromEntries(ALL_KEYS.map((k) => [k, ""]))
const DRAFT_KEY = "ak-questionnaire-draft:pregnancy"

// Helpers live outside the page component so typing never remounts the inputs.
const inputClass = "w-full min-h-[44px] bg-bg-elevated border border-border-subtle focus:border-accent-orange rounded-lg py-2.5 px-3 text-base text-text-primary outline-none"
const labelClass = "text-[#F7EEE8] text-sm font-medium leading-snug"

function Field({ id, label, sub, error, children }: { id?: string; label: string; sub?: string; error?: string; children: React.ReactNode }) {
  return (
    <div id={id} className="space-y-1.5">
      <label className={labelClass}>{label}</label>
      {sub && <p className="text-text-muted text-xs">{sub}</p>}
      {children}
      {error && <p className="text-[#F4A99B] text-xs font-medium">{error}</p>}
    </div>
  )
}

export default function PregnancyQuestionnairePage() {
  const [form, setForm] = useState<Record<string, string>>(BLANK)
  const [uploads, setUploads] = useState<Record<string, string[]>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [restored, setRestored] = useState(false)
  const [droppedPhotos, setDroppedPhotos] = useState(false)
  const [uploadReset, setUploadReset] = useState(0)
  const [website, setWebsite] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  const hydrated = useRef(false)

  // Auto-save: bring back the half-filled draft. Photos cannot be stored, so they are dropped.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY)
      const draft = raw ? JSON.parse(raw) : null
      if (draft?.form && Object.values(draft.form).some((v) => String(v ?? "").trim())) {
        setForm((f) => ({ ...f, ...draft.form }))
        setRestored(true)
        setDroppedPhotos(Boolean(draft.hadPhotos))
        if ("scrollRestoration" in history) history.scrollRestoration = "manual"
        requestAnimationFrame(() => window.scrollTo(0, 0))
      }
    } catch {
      // unreadable draft: start clean
    }
    hydrated.current = true
  }, [])

  useEffect(() => {
    if (!hydrated.current || done) return
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ form, hadPhotos: Object.keys(uploads).length > 0 }))
    } catch {
      // storage full or blocked: the form still works, it just will not resume
    }
  }, [form, uploads, done])

  function set(key: string, val: string) {
    setForm((p) => ({ ...p, [key]: val }))
    setErrors((p) => (p[key] ? { ...p, [key]: "" } : p))
  }

  function startFresh() {
    try {
      localStorage.removeItem(DRAFT_KEY)
    } catch {
      // nothing to clear
    }
    setForm(BLANK)
    setUploads({})
    setErrors({})
    setRestored(false)
    setDroppedPhotos(false)
    setUploadReset((n) => n + 1)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const found: Record<string, string> = {}
    for (const key of REQUIRED) if (!form[key]?.trim()) found[key] = "Required"
    setErrors(found)
    const firstMissing = REQUIRED.find((k) => found[k])
    if (firstMissing) {
      requestAnimationFrame(() => document.getElementById(`f-${firstMissing}`)?.scrollIntoView({ behavior: "smooth", block: "center" }))
      toast.error("Please fill your name, email and phone", { id: "missing-answers" })
      return
    }

    if (isFakePhone(form.q3_phone)) {
      toast.error(FAKE_PHONE_MESSAGE)
      return
    }
    if (form.q2_email && isFakeEmail(form.q2_email)) {
      toast.error(FAKE_EMAIL_MESSAGE)
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch("/api/public/questionnaire", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ formType: "antenatal_joining", name: form.q1_name, tel: form.q3_phone, ...form, ...uploads, website, measure_unit: "in" }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Something went wrong, please try again")
        return
      }
      try {
        localStorage.removeItem(DRAFT_KEY)
      } catch {
        // nothing to clear
      }
      setDone(true)
    } catch {
      toast.error("Network error, please try again")
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return (
      <div data-care="anpn" className="min-h-screen bg-bg-primary flex flex-col items-center justify-center px-6 text-center gap-4">
        <CheckCircle2 className="size-14 text-accent-orange" />
        <p className="font-heading text-2xl text-[#FBE3DC]">Questionnaire Submitted</p>
        <p className="text-[#F7EEE8]/80 text-sm max-w-xs">
          Pleased to have you in #teamAKF. Coach Aman will review your details and get back to you in roughly 7 &ndash; 15 days with your customised plans.
        </p>
      </div>
    )
  }

  return (
    <div data-care="anpn">
      <PublicPageShell eyebrow="Aman Khurana Fitness" title="Pregnancy Care Questionnaire" logoSrc="/images/aman/anpn-logo.png">
        {restored && (
          <div className="ledger p-4 space-y-2">
            <p className="text-[#F7EEE8] text-sm font-semibold">We saved your answers. Continue where you left off.</p>
            {droppedPhotos && (
              <p className="text-text-muted text-xs">Photos are not saved on your phone, so please pick them again before submitting.</p>
            )}
            <button type="button" onClick={startFresh} className="text-accent-orange text-sm font-semibold underline underline-offset-2 min-h-[44px]">
              Start fresh
            </button>
          </div>
        )}
        <div className="ledger p-5">
          <p className="text-[#F7EEE8] text-sm leading-relaxed mb-3">
            Hi, I warmly welcome you to #teamAKF. Pleased to have you in the team. Please fill out the details below. After getting all the details, I shall take roughly 7 - 15 days to get back to you with your customised plans.
          </p>
          <p className="text-text-muted text-xs leading-relaxed">
            Your answers are saved on this phone as you type, so you can close this page and come back later. Only name, email and phone are required.
            Where a question asks for a photo or report, tap the upload button and pick it from your gallery, camera or files (PDF works too).
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          <input
            type="text"
            name="website"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
            style={{ display: "none" }}
          />
          {SECTIONS.map((section) => (
            <div key={section.title} className="ledger p-5 space-y-4">
              <h2 className="font-heading italic text-lg text-accent-orange">{section.title}</h2>
              {section.questions.map((q) => {
                const label = q.required ? `${q.label}*` : q.label
                const kind = q.kind ?? "text"
                return (
                  <Field key={q.key} id={`f-${q.key}`} label={label} sub={q.sub} error={errors[q.key]}>
                    {kind === "area" ? (
                      <textarea value={form[q.key]} onChange={(e) => set(q.key, e.target.value)} rows={3} placeholder={q.placeholder} className={`${inputClass} resize-none`} />
                    ) : kind === "chips" ? (
                      <div className="flex flex-wrap gap-2">
                        {q.options!.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => set(q.key, form[q.key] === opt ? "" : opt)}
                            className={`min-h-[44px] px-4 rounded-full text-sm font-medium border cursor-pointer ${form[q.key] === opt ? "bg-accent-orange text-bg-primary border-accent-orange" : "border-border-subtle text-text-muted"}`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <input
                        type={kind === "number" ? "text" : kind}
                        inputMode={kind === "number" ? "decimal" : kind === "tel" ? "tel" : undefined}
                        value={form[q.key]}
                        onChange={(e) => set(q.key, kind === "number" ? e.target.value.replace(/[^\d.]/g, "") : kind === "tel" ? e.target.value.replace(/[^\d+ ]/g, "") : e.target.value)}
                        placeholder={q.placeholder}
                        className={inputClass}
                      />
                    )}
                  </Field>
                )
              })}
              {section.uploads?.map((u) => (
                <Field key={u.key} label={u.label} sub="Photo or PDF, optional">
                  <PublicUploadField
                    key={`${u.key}-${uploadReset}`}
                    multiple={u.multiple}
                    buttonText={u.button}
                    onChange={(paths) => setUploads((prev) => ({ ...prev, [u.key]: paths }))}
                  />
                </Field>
              ))}
            </div>
          ))}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[52px] rounded-full bg-accent-orange text-bg-primary font-bold text-base disabled:opacity-60 cursor-pointer"
          >
            {submitting ? "Submitting…" : "Submit Questionnaire"}
          </button>
        </form>

        <p className="text-text-muted text-xs leading-relaxed text-center pb-4">
          Regards,<br />
          Aman Khurana - CPT, Nutritionist, Fitness Consultant, Antenatal-Postnatal Exercise Specialist, Maternal &amp; Child Nutrition Specialist
        </p>
      </PublicPageShell>
    </div>
  )
}
