"use client"

import { useEffect, useRef, useState } from "react"
import { FileText, X } from "lucide-react"
import type { PlanDoc } from "@/lib/plan/types"

/**
 * Aman 7 Nov: "like Docs" — small pictures of every PDF page inside the editor, so he sees where each
 * section lands before he sends. Built by the same server PDF as Preview/Send; refreshed 2 s after he stops editing.
 * pdf.js draws the pages (phones can't show a PDF inside a page); its worker is self-hosted in public/.
 */
export default function PagePreview({ doc }: { doc: PlanDoc }) {
  const [show, setShow] = useState(false)
  const [pages, setPages] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [big, setBig] = useState<number | null>(null)
  const seq = useRef(0)
  const drawn = useRef(false)

  useEffect(() => {
    if (!show) return
    const my = ++seq.current
    const t = setTimeout(async () => {
      setBusy(true)
      try {
        const [{ renderPlanPdf }, pdfjs] = await Promise.all([import("@/lib/plan/pdf-client"), import("pdfjs-dist")])
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"
        const blob = await renderPlanPdf(doc)
        if (my !== seq.current) return // he edited again meanwhile: the newer run wins
        const pdf = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise
        const out: string[] = []
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i)
          const vp = page.getViewport({ scale: 1.2 }) // sharp enough to read when tapped open
          const c = document.createElement("canvas")
          c.width = vp.width
          c.height = vp.height
          await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise
          out.push(c.toDataURL("image/jpeg", 0.75))
        }
        await pdf.destroy()
        if (my === seq.current) {
          setPages(out)
          setFailed(false)
          drawn.current = true
        }
      } catch (e) {
        console.error("page preview failed:", e)
        if (my === seq.current) setFailed(true)
      } finally {
        if (my === seq.current) setBusy(false)
      }
    }, drawn.current ? 2000 : 0)
    return () => clearTimeout(t)
  }, [doc, show])

  return (
    <div className="mt-6 rounded-3xl bg-bg-card border border-border-subtle p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold flex items-center gap-2">
          <FileText className="size-5 text-accent-orange" /> Pages
          {show && pages.length > 0 && <span className="text-xs font-normal text-text-muted">{pages.length} pages</span>}
        </p>
        {show ? (
          <span className="text-xs text-text-muted">{busy ? "Updating…" : failed ? "Could not update" : "Up to date"}</span>
        ) : (
          <button
            type="button"
            onClick={() => setShow(true)}
            className="min-h-[44px] px-4 rounded-full bg-white/10 text-sm font-bold cursor-pointer"
          >
            Show pages
          </button>
        )}
      </div>
      {show && (
        <>
          <div className="mt-3 flex gap-3 overflow-x-auto pb-2 snap-x">
            {pages.length === 0 && busy && <div className="h-40 w-28 shrink-0 rounded-lg bg-white/5 animate-pulse" />}
            {pages.map((src, i) => (
              <button key={i} type="button" onClick={() => setBig(i)} className="shrink-0 snap-start cursor-pointer text-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- local data URL */}
                <img src={src} alt={`Page ${i + 1}`} className={`w-28 rounded-lg bg-white ${busy ? "opacity-60" : ""}`} />
                <span className="mt-1 block text-xs text-text-muted">Page {i + 1}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-text-muted">Tap a page to see it big. Changes show here 2 seconds after you stop typing.</p>
        </>
      )}
      {big !== null && pages[big] && (
        <div className="fixed inset-0 z-[60] bg-black/90 overflow-y-auto p-3" onClick={() => setBig(null)}>
          <div className="max-w-[430px] mx-auto">
            <div className="flex items-center justify-between mb-2 text-sm font-bold">
              <span>
                Page {big + 1} of {pages.length}
              </span>
              <button type="button" aria-label="Close" className="size-11 grid place-items-center rounded-full bg-white/10 cursor-pointer">
                <X className="size-5" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element -- local data URL */}
            <img src={pages[big]} alt={`Page ${big + 1}`} className="w-full rounded-lg bg-white" />
          </div>
        </div>
      )}
    </div>
  )
}
