"use client"

import { useState } from "react"
import { useEscapeClose } from "@/components/coach/HomeSheet"
import { Copy, MessageCircle, X } from "lucide-react"
import toast from "react-hot-toast"
import { waLink } from "@/lib/quick-manage"
import { openUrl } from "@/lib/utils"

const PRESETS = [5000, 8000, 11000, 15000, 21000]
const input = "w-full h-12 rounded-[14px] bg-[#201C19] px-3.5 text-white text-base outline-none focus:ring-1 focus:ring-[#FF6A1A]"

/** Payment link for someone who is not a client yet: UPI + bank (+ Razorpay when set up). */
export default function PaymentLinkModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [amount, setAmount] = useState("")
  const [pkg, setPkg] = useState("")
  useEscapeClose(isOpen, onClose)
  if (!isOpen) return null

  const qs = new URLSearchParams({ ...(amount && { a: amount }), ...(name.trim() && { n: name.trim() }), ...(pkg.trim() && { p: pkg.trim() }) })
  const link = `${window.location.origin}/pay${qs.toString() ? `?${qs}` : ""}`
  const first = name.trim().split(/\s+/)[0]
  const msg = `Hi${first ? ` ${first}` : ""}, welcome to Aman Khurana Fitness 💪${pkg.trim() ? `\nPackage: ${pkg.trim()}` : ""}${amount ? `\nAmount: ₹${Number(amount).toLocaleString("en-IN")}` : ""}\n\nPay here (UPI / bank transfer):\n${link}\n\nOnce paid, reply here and we will get you started.`
  const wa = waLink(phone, msg) ?? `https://wa.me/?text=${encodeURIComponent(msg)}`

  return (
    <div className="fixed inset-0 z-[70] flex items-end bg-black/75" onClick={onClose}>
      <div className="w-full max-w-lg mx-auto rounded-t-[28px] bg-[#171412] text-white max-h-[85vh] overflow-y-auto p-5 pb-8 space-y-4 shadow-[0_-10px_40px_rgba(0,0,0,0.8)]" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="w-10 h-1 rounded-full bg-white/20 mx-auto" />
        <div className="flex items-center justify-between">
          <h3 className="text-xl font-semibold">Payment link</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="size-11 grid place-items-center rounded-full bg-[#201C19] cursor-pointer"><X className="size-5" /></button>
        </div>
        <p className="text-sm text-[#9A918A]">For a new person, before you add them as a client.</p>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className={input} />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="WhatsApp number (optional)" inputMode="tel" className={input} />
        <input value={pkg} onChange={(e) => setPkg(e.target.value)} placeholder="Package (optional), e.g. Fat Loss 12 Weeks" className={input} />
        <div>
          <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} placeholder="Amount ₹" inputMode="numeric" className={input} />
          <div className="flex flex-wrap gap-2 mt-2">
            {PRESETS.map((p) => (
              <button key={p} type="button" onClick={() => setAmount(String(p))} className={`h-11 px-3.5 rounded-full text-sm font-semibold cursor-pointer ${amount === String(p) ? "bg-[#FF6A1A] text-black" : "bg-[#201C19]"}`}>₹{p.toLocaleString("en-IN")}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button type="button" onClick={() => { navigator.clipboard.writeText(link).then(() => toast.success("Link copied"), () => toast.error("Could not copy")) }} className="h-14 rounded-[14px] bg-[#201C19] font-bold flex items-center justify-center gap-2 cursor-pointer"><Copy className="size-5" /> Copy link</button>
          <button type="button" onClick={() => openUrl(wa)} className="h-14 rounded-[14px] bg-[#25D366] text-black font-bold flex items-center justify-center gap-2 cursor-pointer"><MessageCircle className="size-5" /> WhatsApp</button>
        </div>
        <a href={link} target="_blank" rel="noopener noreferrer" className="block text-center text-sm text-[#FF6A1A] font-semibold">See what they will see</a>
      </div>
    </div>
  )
}
