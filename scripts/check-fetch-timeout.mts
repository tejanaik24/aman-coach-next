// Run: npx tsx scripts/check-fetch-timeout.mts  (Aman 1 Nov freeze: first call hangs, retry must answer in ~2 s)
import assert from "node:assert"
import http from "node:http"
import { fetchWithTimeout } from "../src/lib/supabase/middleware"

let n = 0
const srv = http.createServer((_req, res) => { if (n++ === 0) return; res.end("ok") }) // 1st request never answers
srv.listen(0, async () => {
  const port = (srv.address() as { port: number }).port
  const t = Date.now()
  const r = await fetchWithTimeout(`http://127.0.0.1:${port}/auth/v1/user`)
  const ms = Date.now() - t
  assert.equal(await r.text(), "ok")
  assert.ok(ms >= 1900 && ms < 3500, `took ${ms} ms`)
  console.log(`ok: hung call dropped, retry answered after ${ms} ms`)
  srv.closeAllConnections(); srv.close()
})
