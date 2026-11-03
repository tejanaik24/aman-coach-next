// Run: npx tsx scripts/check-resilient-fetch.mts  (Aman 3 Nov freeze: stuck read retried, slow downloads kept, writes never re-sent)
import assert from "node:assert"
import http from "node:http"
import { makeResilientFetch } from "../src/lib/resilient-fetch"

const rf = makeResilientFetch(fetch)
const hits: Record<string, number> = {}
const srv = http.createServer((req, res) => {
  const k = `${req.method} ${req.url}`
  hits[k] = (hits[k] ?? 0) + 1
  if (req.url === "/stuck" && hits[k] === 1) return // first read never answers
  if (req.url === "/slow-body") {
    res.writeHead(200) // headers at once, body after 5 s: must NOT be cut off
    res.write("part1-")
    return setTimeout(() => res.end("part2"), 5000)
  }
  if (req.url === "/write-stuck") return // a write that never answers: must not be sent twice
  res.end("ok")
})

srv.listen(0, async () => {
  const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`

  let t = Date.now()
  assert.equal(await (await rf(base + "/stuck")).text(), "ok")
  const ms = Date.now() - t
  assert.ok(ms >= 3900 && ms < 6000, `stuck read took ${ms} ms`)
  assert.equal(hits["GET /stuck"], 2)
  console.log(`ok: stuck read retried, answered after ${ms} ms (was ~10.7 s + error)`)

  t = Date.now()
  assert.equal(await (await rf(base + "/slow-body")).text(), "part1-part2")
  assert.equal(hits["GET /slow-body"], 1)
  console.log(`ok: slow download kept going (${Date.now() - t} ms, not cut at 4 s)`)

  const ctl = new AbortController()
  setTimeout(() => ctl.abort(), 6000)
  await rf(base + "/write-stuck", { method: "POST", body: "x", signal: ctl.signal }).catch(() => {})
  assert.equal(hits["POST /write-stuck"], 1, "write was sent twice")
  console.log("ok: a write is never re-sent")

  const c2 = new AbortController()
  const p = rf(base + "/stuck2", { signal: c2.signal })
  c2.abort()
  await assert.rejects(p)
  console.log("ok: caller cancel still works")

  srv.closeAllConnections()
  srv.close()
})
