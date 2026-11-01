"use client"

import { loginIdentifierToEmail } from "@/lib/phone-login"
import { useState, useRef, useLayoutEffect, useEffect, type FormEvent } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Image from "next/image"
import { gsap } from "gsap"
import { createClient } from "@/lib/supabase/client"
import { EASE, DURATION, STAGGER } from "@/lib/animations"

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [forgotMode, setForgotMode] = useState(false)
  const [forgotSent, setForgotSent] = useState<{ message: string; waHelpUrl?: string } | null>(null)

  const searchParams = useSearchParams()
  const isLinkExpired = searchParams.get("error") === "link_expired"

  const heroPhotoRef = useRef<HTMLDivElement>(null)
  const goldTextRef = useRef<HTMLDivElement>(null)
  const formCardRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      // Ken Burns slow zoom on hero photo
      gsap.fromTo(
        heroPhotoRef.current,
        { scale: 1.15 },
        { scale: 1, duration: DURATION.kenBurns, ease: "none" }
      )

      const tl = gsap.timeline({ defaults: { ease: EASE.smooth } })
      tl.fromTo(
        goldTextRef.current?.querySelectorAll(".reveal-line") ?? [],
        { y: 24, opacity: 0 },
        { y: 0, opacity: 1, duration: DURATION.base, stagger: STAGGER.base }
      ).fromTo(
        formCardRef.current,
        { yPercent: 8, opacity: 0 },
        { yPercent: 0, opacity: 1, duration: DURATION.slow, ease: EASE.smooth },
        "-=0.4"
      ).fromTo(
        formCardRef.current?.querySelectorAll(".field-stagger") ?? [],
        { y: 20, opacity: 0 },
        { y: 0, opacity: 1, duration: DURATION.fast, stagger: STAGGER.tight },
        "-=0.6"
      )
    })
    return () => ctx.revert()
  }, [])

  // Opened from a WhatsApp sign-in link: the session arrives in the URL hash, so finish signing in here.
  useEffect(() => {
    if (typeof window === "undefined" || !window.location.hash.includes("access_token")) return
    let cancelled = false
    setLoading(true)
    ;(async () => {
      try {
        const supabase = createClient()
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) throw new Error("no session")
        const { data: profile } = await supabase.from("profiles").select("role").eq("id", session.user.id).single()
        if (cancelled) return
        router.replace(profile?.role === "coach" ? "/dashboard" : "/home")
      } catch {
        if (!cancelled) {
          setLoading(false)
          setError("This sign-in link has expired. Ask Aman to send a new one.")
        }
      }
    })()
    return () => { cancelled = true }
  }, [router])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError("")
    if (!email.trim() || !password) { setError("Enter your mobile number (or email) and password"); return }
    setLoading(true)
    try {
      const supabase = createClient()
      const targetEmail = loginIdentifierToEmail(email)
      let { error: err } = await supabase.auth.signInWithPassword({ email: targetEmail, password })
      // Most accounts sign in with a real email, not the phone placeholder: let the server find the
      // account by this number and sign in there (the email never comes back to the browser)
      if (err?.message === "Invalid login credentials" && !email.includes("@")) {
        const r = await fetch("/api/auth/phone-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: email, password }),
        }).then((x) => x.json()).catch(() => null)
        if (r?.ok) err = null
        else if (r?.error) { setError(r.error); return }
      }
      if (err) { setError(err.message === "Invalid login credentials" ? "Wrong mobile number or password. Please try again." : "Could not sign in. Please try again."); return }

      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { setError("Login failed. Try again."); return }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role, must_reset_password")
        .eq("id", user.id)
        .single()

      if (profile?.must_reset_password) { router.replace("/reset-password"); return }
      const role = profile?.role
      if (role === "coach") router.replace("/dashboard")
      else if (role === "client") router.replace("/home")
      else router.replace("/onboarding")
    } catch {
      setError("Login failed. Try again.")
    } finally {
      setLoading(false)
    }
  }

  async function handleForgotPassword(e: FormEvent) {
    e.preventDefault()
    setError("")
    setForgotSent(null)
    if (!email.trim()) {
      setError("Enter your mobile number or email first.")
      return
    }
    setLoading(true)
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: email.trim() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || "Could not send password reset link.")
        return
      }
      setForgotSent({
        message:
          data.message ||
          "If this account exists, we have sent a reset link. If you do not receive it in a few minutes, message Coach Aman on WhatsApp.",
        waHelpUrl: data.waHelpUrl,
      })
    } catch {
      setError("Could not send password reset link. Try again.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative flex flex-col h-dvh bg-bg-primary overflow-hidden">
      {/* Full-bleed hero photo */}
      <div className="absolute inset-0 h-[42%] overflow-hidden">
        <div ref={heroPhotoRef} className="relative w-full h-full">
          <Image
            src="/images/aman/aman-workout-hero.webp"
            alt=""
            fill
            priority
            className="object-cover"
            style={{ objectPosition: "center 20%" }}
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-bg-primary" />
        <div className="absolute inset-0 bg-gradient-to-t from-bg-primary via-transparent to-transparent" />
      </div>

      {/* Gold reveal headline over hero */}
      <div ref={goldTextRef} className="relative z-10 px-6 pt-14 shrink-0">
        <div className="overflow-hidden">
          <p className="reveal-line text-[11px] font-semibold uppercase tracking-[0.25em] text-accent-orange">
            Aman Khurana Fitness
          </p>
        </div>
        <div className="overflow-hidden mt-2">
          <h1 className="reveal-line font-heading font-bold text-3xl text-text-primary leading-tight">
            Welcome Back,
          </h1>
        </div>
        <div className="overflow-hidden">
          <h1 className="reveal-line font-heading font-bold text-3xl text-accent-orange leading-tight">
            Champion.
          </h1>
        </div>
      </div>

      {/* Form card — fills remaining viewport height, flush to bottom */}
      <div className="relative z-10 flex-1 px-4 min-h-0">
        <div
          ref={formCardRef}
          className="h-full flex flex-col rounded-t-[28px] border-t border-x border-border-subtle bg-bg-surface/90 backdrop-blur-xl p-6 pt-8 space-y-5 shadow-[0_0_40px_rgba(255,106,26,0.06)] overflow-y-auto"
          style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }}
        >
          <div className="field-stagger space-y-1">
            <p className="text-xs text-text-muted">
              {forgotMode
                ? "Enter your mobile number or email to receive a password reset link."
                : "Log in to check progress, diet, and training."}
            </p>
          </div>

          {searchParams.get("error") === "already_set" && (
            <p className="text-[11px] font-medium text-white bg-white/10 px-3 py-2 rounded-lg">
              Your password is already set. Log in with your mobile number and password.
            </p>
          )}
          {isLinkExpired && (
            <p className="text-[11px] font-medium text-danger bg-danger/10 px-3 py-2 rounded-lg">
              This link has expired. Log in with your mobile number, or ask Coach Aman for a new link.
            </p>
          )}

          {!forgotMode ? (
            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="field-stagger flex flex-col gap-1.5">
                <label className="text-[10px] font-semibold text-text-muted uppercase tracking-wider">
                  Mobile number or email
                </label>
                <input
                  type="text"
                  inputMode="text"
                  autoComplete="username"
                  placeholder="e.g. 98765 43210"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError("") }}
                  className="w-full bg-bg-elevated border border-border-subtle focus:border-accent-orange rounded-xl px-4 py-3 text-sm text-text-primary placeholder:text-text-muted transition-colors outline-none"
                  autoFocus
                  required
                />
              </div>

              <div className="field-stagger flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-semibold text-text-muted uppercase tracking-wider">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => { setForgotMode(true); setError(""); setForgotSent(null) }}
                    className="text-[11px] font-semibold text-accent-orange hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setError("") }}
                  className="w-full bg-bg-elevated border border-border-subtle focus:border-accent-orange rounded-xl px-4 py-3 text-sm text-text-primary placeholder:text-text-muted transition-colors outline-none"
                  required
                />
                {error && (
                  <p className="text-[11px] font-medium text-danger bg-danger/10 px-3 py-2 rounded-lg mt-1">
                    {error}
                  </p>
                )}
              </div>

              <div className="field-stagger pt-1">
                <button
                  type="submit"
                  disabled={loading || !email.trim() || !password}
                  className="w-full bg-accent-orange text-bg-primary font-heading font-bold text-sm py-4 rounded-full transition-transform active:scale-[0.98] disabled:opacity-50 flex items-center justify-center cursor-pointer"
                >
                  {loading
                    ? <div className="w-4 h-4 border-2 border-bg-primary/30 border-t-bg-primary rounded-full animate-spin" />
                    : "Sign In"}
                </button>
              </div>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={handleForgotPassword}>
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-semibold text-text-muted uppercase tracking-wider">
                  Mobile number or email
                </label>
                <input
                  type="text"
                  inputMode="text"
                  autoComplete="username"
                  placeholder="e.g. 98765 43210 or email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(""); setForgotSent(null) }}
                  className="w-full bg-bg-elevated border border-border-subtle focus:border-accent-orange rounded-xl px-4 py-3 text-sm text-text-primary placeholder:text-text-muted transition-colors outline-none"
                  autoFocus
                  required
                />
                {error && (
                  <p className="text-[11px] font-medium text-danger bg-danger/10 px-3 py-2 rounded-lg mt-1">
                    {error}
                  </p>
                )}
                {forgotSent && (
                  <div className="rounded-xl bg-accent-orange/15 border border-accent-orange/30 p-3.5 space-y-2.5 mt-1">
                    <p className="text-xs font-semibold text-text-primary">{forgotSent.message}</p>
                    {forgotSent.waHelpUrl && (
                      <a
                        href={forgotSent.waHelpUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2.5 px-4 rounded-xl bg-[#25D366] text-black text-xs font-bold flex items-center justify-center gap-1.5"
                      >
                        Message Coach Aman on WhatsApp (+91 98156 90656) →
                      </a>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="submit"
                  disabled={loading || !email.trim()}
                  className="w-full bg-accent-orange text-bg-primary font-heading font-bold text-sm py-3.5 rounded-full transition-transform active:scale-[0.98] disabled:opacity-50 flex items-center justify-center cursor-pointer"
                >
                  {loading
                    ? <div className="w-4 h-4 border-2 border-bg-primary/30 border-t-bg-primary rounded-full animate-spin" />
                    : "Send Password Reset Link"}
                </button>
                <button
                  type="button"
                  onClick={() => { setForgotMode(false); setError(""); setForgotSent(null) }}
                  className="w-full py-2.5 text-xs font-bold text-text-muted hover:text-text-primary cursor-pointer"
                >
                  ← Back to Sign In
                </button>
              </div>
            </form>
          )}

          <p className="field-stagger text-center text-[10px] text-text-muted">
            Premium Fitness Coaching. Designed for results.
          </p>
        </div>
      </div>
    </div>
  )
}
