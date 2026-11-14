import assert from "node:assert"
import { execSync } from "node:child_process"
import { existsSync, unlinkSync } from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

const tmpFile = path.resolve("./scripts/tmp-resilient-fetch.mjs")

function fakeResponse(text, status = 200) {
  return new Response(text, { status })
}

async function run() {
  try {
    execSync(`npx esbuild src/lib/resilient-fetch.ts --format=esm --outfile="${tmpFile}"`, {
      stdio: "pipe",
    })

    const { makeResilientFetch, HEDGE_MS, GIVE_UP_MS } = await import(pathToFileURL(tmpFile).href)

    // Check defaults
    assert.strictEqual(HEDGE_MS, 1200, "default HEDGE_MS should be 1200")
    assert.strictEqual(GIVE_UP_MS, 4000, "default GIVE_UP_MS should be 4000")

    // 1. fast answer -> 1 call only
    {
      let callCount = 0
      const base = async () => {
        callCount++
        await new Promise((r) => setTimeout(r, 10))
        return fakeResponse("fast")
      }
      const rf = makeResilientFetch(base, { hedgeMs: 50, giveUpMs: 150 })
      const res = await rf("https://example.com/api/fast")
      const text = await res.text()
      assert.strictEqual(text, "fast")
      await new Promise((r) => setTimeout(r, 80))
      assert.strictEqual(callCount, 1, "fast answer should only result in 1 call")
      console.log("PASS: fast answer -> 1 call only")
    }

    // 2. first hangs forever, second answers -> result from second, total time ~hedgeMs + second's time, first got aborted
    {
      const calls = []
      const base = (_input, init) => {
        const callIdx = calls.length + 1
        const record = { idx: callIdx, signal: init?.signal }
        calls.push(record)
        return new Promise((resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"))
          })
          if (callIdx === 1) {
            // first hangs forever
          } else if (callIdx === 2) {
            setTimeout(() => resolve(fakeResponse("from-second")), 25)
          }
        })
      }
      const hedgeMs = 50
      const giveUpMs = 150
      const rf = makeResilientFetch(base, { hedgeMs, giveUpMs })
      const t0 = Date.now()
      const res = await rf("https://example.com/api/hang1")
      const duration = Date.now() - t0
      const text = await res.text()
      assert.strictEqual(text, "from-second")
      assert.ok(
        duration >= hedgeMs - 10 && duration < hedgeMs + 100,
        `total time ~hedgeMs + second's time (got ${duration} ms, expected ~${hedgeMs + 25} ms)`
      )
      assert.strictEqual(calls.length, 2, "should have 2 calls")
      assert.strictEqual(calls[0].signal?.aborted, true, "first call should be aborted")
      assert.strictEqual(calls[1].signal?.aborted, false, "second call should NOT be aborted")
      console.log(`PASS: first hangs forever, second answers (~${duration} ms, first aborted)`)
    }

    // 3. first answers slowly (after hedge started) before the second -> first's result used, second aborted
    {
      const calls = []
      const base = (_input, init) => {
        const callIdx = calls.length + 1
        const record = { idx: callIdx, signal: init?.signal }
        calls.push(record)
        return new Promise((resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"))
          })
          if (callIdx === 1) {
            setTimeout(() => resolve(fakeResponse("from-first")), 80)
          } else if (callIdx === 2) {
            setTimeout(() => resolve(fakeResponse("from-second")), 70)
          }
        })
      }
      const hedgeMs = 50
      const giveUpMs = 150
      const rf = makeResilientFetch(base, { hedgeMs, giveUpMs })
      const t0 = Date.now()
      const res = await rf("https://example.com/api/slow-first")
      const duration = Date.now() - t0
      const text = await res.text()
      assert.strictEqual(text, "from-first")
      assert.strictEqual(calls.length, 2, "second hedge should have started")
      assert.strictEqual(calls[0].signal?.aborted, false, "first call should NOT be aborted")
      assert.strictEqual(calls[1].signal?.aborted, true, "second call should be aborted")
      console.log(`PASS: first answers slowly before second (first used, second aborted, took ${duration} ms)`)
    }

    // 4. first errors, second answers -> second's result
    {
      const calls = []
      const base = (_input, init) => {
        const callIdx = calls.length + 1
        calls.push({ idx: callIdx, signal: init?.signal })
        return new Promise((resolve, reject) => {
          if (callIdx === 1) {
            setTimeout(() => reject(new Error("Network connection lost")), 10)
          } else if (callIdx === 2) {
            setTimeout(() => resolve(fakeResponse("recovered-second")), 20)
          }
        })
      }
      const rf = makeResilientFetch(base, { hedgeMs: 50, giveUpMs: 150 })
      const res = await rf("https://example.com/api/first-err")
      const text = await res.text()
      assert.strictEqual(text, "recovered-second")
      console.log("PASS: first errors, second answers -> second's result")
    }

    // 5. all attempts error -> throws
    {
      let callCount = 0
      const base = () => {
        callCount++
        return new Promise((resolve, reject) => {
          setTimeout(() => reject(new Error(`Attempt ${callCount} failed`)), 10)
        })
      }
      const rf = makeResilientFetch(base, { hedgeMs: 30, giveUpMs: 90 })
      await assert.rejects(
        async () => {
          await rf("https://example.com/api/all-fail")
        },
        /Attempt \d failed/
      )
      assert.strictEqual(callCount, 3, "should attempt 3 times before failing completely")
      console.log("PASS: all attempts error -> throws after 3 attempts")
    }

    // 6. caller aborts -> throws, all attempts aborted
    {
      const calls = []
      const base = (_input, init) => {
        const callIdx = calls.length + 1
        const record = { idx: callIdx, signal: init?.signal }
        calls.push(record)
        return new Promise((resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"))
          })
        })
      }
      const rf = makeResilientFetch(base, { hedgeMs: 40, giveUpMs: 120 })
      const callerCtl = new AbortController()
      const promise = rf("https://example.com/api/abort-test", { signal: callerCtl.signal })

      await new Promise((r) => setTimeout(r, 60))
      assert.strictEqual(calls.length, 2, "2 calls should be running before caller aborts")
      callerCtl.abort()

      await assert.rejects(promise)
      for (const call of calls) {
        assert.strictEqual(call.signal?.aborted, true, `call ${call.idx} should be aborted by caller`)
      }
      console.log("PASS: caller aborts -> throws, all attempts aborted")
    }

    // 7. POST never hedged (1 call even if slow)
    {
      let callCount = 0
      const base = async () => {
        callCount++
        await new Promise((r) => setTimeout(r, 100))
        return fakeResponse("post ok")
      }
      const rf = makeResilientFetch(base, { hedgeMs: 30, giveUpMs: 90 })
      const res = await rf("https://example.com/api/post", {
        method: "POST",
        body: JSON.stringify({ a: 1 }),
      })
      const text = await res.text()
      assert.strictEqual(text, "post ok")
      assert.strictEqual(callCount, 1, "POST must never be hedged")
      console.log("PASS: POST never hedged (1 call even if slow)")
    }

    console.log("\nALL 7 TESTS PASSED!")
  } finally {
    if (existsSync(tmpFile)) {
      unlinkSync(tmpFile)
    }
  }
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
