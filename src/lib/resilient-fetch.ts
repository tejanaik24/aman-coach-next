/**
 * Aman's freeze (measured 11-14 Nov): the database server (VPS, coach-api.nifsindia.net)
 * drops about 1 in 20-30 new connections, hanging requests for 1.5-30 s even while idle.
 * The fix for reads (GET/HEAD): hedged requests. If no response headers arrive after
 * HEDGE_MS (1200 ms), a 2nd identical request is started on a fresh connection WITHOUT aborting
 * the 1st. Whichever answers first wins; the other is aborted. If both are still silent at
 * GIVE_UP_MS (4000 ms) after the start, a 3rd (last) attempt is started and we wait for any
 * of the three. Timers only cover until response headers arrive; once returned, body downloads
 * are never cut.
 * Writes are never re-sent (they might have arrived); they are only retried when the connection
 * never opened.
 */
export const HEDGE_MS = 1200
export const GIVE_UP_MS = 4000

export type ResilientFetchOptions = {
  hedgeMs?: number
  giveUpMs?: number
}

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

const getPath = (input: RequestInfo | URL) => {
  const url = input instanceof Request ? input.url : String(input)
  return url.split("?")[0]
}

export function makeResilientFetch(base: Fetch = fetch, options?: ResilientFetchOptions): Fetch {
  const hedgeMs = options?.hedgeMs ?? HEDGE_MS
  const giveUpMs = options?.giveUpMs ?? GIVE_UP_MS

  return async (input, init) => {
    if (!isRead(init, input)) {
      try {
        return await base(input, init)
      } catch (err) {
        if (neverConnected(err)) return base(input, init)
        throw err
      }
    }

    if (init?.signal?.aborted) {
      return base(input, init)
    }

    return new Promise<Response>((resolve, reject) => {
      let settled = false
      let runningCount = 0
      let attemptsStarted = 0
      const controllers = new Map<number, AbortController>()
      const errors: unknown[] = []
      let hedgeTimer: ReturnType<typeof setTimeout> | null = null
      let giveUpTimer: ReturnType<typeof setTimeout> | null = null

      const clearTimers = () => {
        if (hedgeTimer) {
          clearTimeout(hedgeTimer)
          hedgeTimer = null
        }
        if (giveUpTimer) {
          clearTimeout(giveUpTimer)
          giveUpTimer = null
        }
      }

      const onCallerAbort = () => {
        if (settled) return
        settled = true
        clearTimers()
        for (const ctl of controllers.values()) {
          ctl.abort(init?.signal?.reason)
        }
        const reason = init?.signal?.reason ?? new DOMException("This operation was aborted", "AbortError")
        reject(reason)
      }

      if (init?.signal) {
        init.signal.addEventListener("abort", onCallerAbort, { once: true })
      }

      const launchAttempt = (attemptNum: number) => {
        if (settled || attemptsStarted >= attemptNum) return
        attemptsStarted = attemptNum
        runningCount++

        if (attemptNum > 1) {
          console.warn(`[db] hedge attempt ${attemptNum}: ${getPath(input)}`)
        }

        const ctl = new AbortController()
        controllers.set(attemptNum, ctl)

        const forwardCallerAbort = () => {
          ctl.abort(init?.signal?.reason)
        }
        if (init?.signal) {
          init.signal.addEventListener("abort", forwardCallerAbort, { once: true })
        }

        const handleAttemptError = (err: unknown) => {
          if (init?.signal) {
            init.signal.removeEventListener("abort", forwardCallerAbort)
          }
          runningCount--
          errors.push(err)

          if (settled) return

          if (init?.signal?.aborted) {
            settled = true
            clearTimers()
            for (const otherCtl of controllers.values()) {
              otherCtl.abort(init?.signal?.reason)
            }
            reject(err)
            return
          }

          if (runningCount > 0) {
            return
          }

          if (attemptsStarted < 3) {
            const nextAttempt = attemptsStarted + 1
            if (nextAttempt === 2 && hedgeTimer) {
              clearTimeout(hedgeTimer)
              hedgeTimer = null
            } else if (nextAttempt === 3 && giveUpTimer) {
              clearTimeout(giveUpTimer)
              giveUpTimer = null
            }
            launchAttempt(nextAttempt)
          } else {
            settled = true
            clearTimers()
            if (init?.signal) {
              init.signal.removeEventListener("abort", onCallerAbort)
            }
            reject(errors[errors.length - 1] ?? err)
          }
        }

        try {
          const promise = base(input, { ...init, signal: ctl.signal })
          promise
            .then((response) => {
              if (settled) {
                ctl.abort()
                return
              }
              settled = true
              clearTimers()

              if (init?.signal) {
                init.signal.removeEventListener("abort", onCallerAbort)
              }

              for (const [num, otherCtl] of controllers.entries()) {
                if (num !== attemptNum) {
                  otherCtl.abort()
                }
              }

              resolve(response)
            })
            .catch(handleAttemptError)
        } catch (err) {
          handleAttemptError(err)
        }
      }

      launchAttempt(1)

      hedgeTimer = setTimeout(() => {
        if (!settled && attemptsStarted < 2) {
          launchAttempt(2)
        }
      }, hedgeMs)

      giveUpTimer = setTimeout(() => {
        if (!settled && attemptsStarted < 3) {
          launchAttempt(3)
        }
      }, giveUpMs)
    })
  }
}

export const resilientFetch: Fetch = (input, init) => makeResilientFetch(globalThis.fetch)(input, init)
