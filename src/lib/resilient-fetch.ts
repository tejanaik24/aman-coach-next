/**
 * Aman's freeze (3 Nov, measured): about 1 in 20 NEW connections to the VPS (coach-api) never connects,
 * so a read hung ~10.7 s and then failed (UND_ERR_CONNECT_TIMEOUT). Google from the same network: 0 of 40;
 * VPS: 5% ping loss. The fix for the app: a read that has no answer in 4 s is dropped and tried again on a
 * fresh connection. The 4 s only runs until the reply starts, so big photo/PDF downloads are never cut off.
 * Writes are never re-sent (they might have arrived); they are only retried when the connection never opened.
 */
const FIRST_ANSWER_MS = 4000

type Fetch = typeof fetch

const isRead = (init?: RequestInit, input?: RequestInfo | URL) => {
  const m = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase()
  return m === "GET" || m === "HEAD"
}

// Node (undici) says when the socket never opened: then nothing was sent and a retry is always safe
const neverConnected = (err: unknown) => {
  const code = (err as { cause?: { code?: string } })?.cause?.code
  return code === "UND_ERR_CONNECT_TIMEOUT" || code === "ECONNREFUSED"
}

export function makeResilientFetch(base: Fetch = fetch): Fetch {
  return async (input, init) => {
    if (!isRead(init, input)) {
      try {
        return await base(input, init)
      } catch (err) {
        if (neverConnected(err)) return base(input, init)
        throw err
      }
    }
    if (init?.signal?.aborted) return base(input, init)
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), FIRST_ANSWER_MS)
    const onOuterAbort = () => ctl.abort()
    init?.signal?.addEventListener("abort", onOuterAbort, { once: true })
    try {
      // headers arrived: clear the timer so a long body download keeps going
      return await base(input, { ...init, signal: ctl.signal })
    } catch (err) {
      init?.signal?.removeEventListener("abort", onOuterAbort)
      if (init?.signal?.aborted) throw err // the caller cancelled it, not us
      console.warn(`[db] no answer in ${FIRST_ANSWER_MS} ms, retrying on a new connection:`, String(input instanceof Request ? input.url : input).split("?")[0])
      return base(input, init)
    } finally {
      clearTimeout(timer) // the caller's own cancel stays linked for the body download
    }
  }
}

export const resilientFetch: Fetch = (input, init) => makeResilientFetch(globalThis.fetch)(input, init)
