export interface FeeLike {
  amount?: number | string | null
  amount_paid?: number | string | null
  amountPaid?: number | string | null
  status?: string | null
}

/**
 * final amount = fees.amount (already package fee - discount + other charges).
 */
export function finalAmount(fee: FeeLike): number {
  const n = Number(fee.amount ?? 0)
  return Number.isFinite(n) ? Math.max(n, 0) : 0
}

/**
 * paid so far = fees.amount_paid.
 * If status = 'paid' and amount_paid is 0 or less than amount, treat paid so far as the full amount (old rows).
 */
export function paidSoFar(fee: FeeLike): number {
  const finalAmt = finalAmount(fee)
  const rawPaid = Number(fee.amount_paid ?? fee.amountPaid ?? 0)
  const cleanPaid = Number.isFinite(rawPaid) ? Math.max(rawPaid, 0) : 0
  if (fee.status === "paid" && cleanPaid < finalAmt) {
    return finalAmt
  }
  return cleanPaid
}

/**
 * amount due = max(final amount - paid so far, 0).
 * A bill with status 'paid' always has due = 0.
 */
export function amountDue(fee: FeeLike): number {
  if (fee.status === "paid") return 0
  return Math.max(finalAmount(fee) - paidSoFar(fee), 0)
}

/**
 * True if status is 'paid' or (finalAmount > 0 and paidSoFar >= finalAmount).
 */
export function isFullyPaid(fee: FeeLike): boolean {
  const finalAmt = finalAmount(fee)
  return fee.status === "paid" || (finalAmt > 0 && paidSoFar(fee) >= finalAmt)
}


export interface EmiRow extends FeeLike {
  id: string
  emi_no?: number | null
  notes?: string | null
}

export interface EmiSummary {
  no: number
  total: number
  partAmount: number
  packageFee: number
  discount: number
  otherCharges: number
  finalAmount: number
  paid: number
}

const rupees = (s?: string) => (s ? Number(s.replace(/,/g, "")) : 0)

/**
 * Whole-package view of one EMI bill (Aman 5 Nov: EMI 1 bill showed ₹20k "paid in full";
 * it must show package ₹75k, discount, ₹60k, paid so far, balance).
 * Package fee + discount live only in EMI 1's note, written by PaymentModal:
 * "Package ₹75,000 - discount ₹15,000 + other charges ₹X = ₹60,000, in 3 EMIs".
 * ponytail: parses that note; add emi package_fee/discount columns if the note format ever changes.
 */
export function summarizeEmi(rows: EmiRow[], feeId: string): EmiSummary | null {
  const me = rows.find((r) => r.id === feeId)
  if (!me?.emi_no || rows.length < 2) return null
  const total = finalAmountSum(rows)
  const paid = rows.reduce((t, r) => t + paidSoFar(r), 0)
  const note = rows.find((r) => r.emi_no === 1)?.notes ?? ""
  const m = note.match(/Package ₹([\d,]+)(?: - discount ₹([\d,]+))?(?: \+ other charges ₹([\d,]+))? = ₹([\d,]+)/)
  const ok = m && rupees(m[4]) === total
  return {
    no: me.emi_no,
    total: rows.length,
    partAmount: finalAmount(me),
    packageFee: ok ? rupees(m[1]) : total,
    discount: ok ? rupees(m[2]) : 0,
    otherCharges: ok ? rupees(m[3]) : 0,
    finalAmount: total,
    paid,
  }
}

function finalAmountSum(rows: FeeLike[]) {
  return rows.reduce((t, r) => t + finalAmount(r), 0)
}
