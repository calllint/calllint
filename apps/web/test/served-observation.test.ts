import { it } from "vitest"
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { onRequest as install } from "../functions/install/_middleware.js"
import { onRequest as trust } from "../functions/trust/_middleware.js"
import { onRequest as api } from "../functions/v1/public/[[path]].js"
import { age, state, projectIndex } from "../edge/observation.js"

const file = (path: string) => readFileSync(new URL("../public/" + path, import.meta.url), "utf8")
const raw = file("trust/index.json")
const index = JSON.parse(raw)
const live = index.entries.find((e: any) => e.status === "baked" && e.canonicalName.startsWith("mcp-registry/"))
const slug = live.canonicalName
const path = "/install/" + slug + "/"
const json = path + "index.json"
const snapshot = Date.parse(live.observedAt)
const DAY = 86_400_000
const asset = (p: string) => file(p.slice(1) + (p.endsWith("/") ? "index.html" : ""))
const contract = asset(json)

function ctx(p: string, opts: RequestInit = {}, overrides: Record<string, string | null> = {}) {
  const fetch = async (input: Request | string | URL) => {
    const req = new Request(input)
    const key = new URL(req.url).pathname
    assert.equal(req.method, "GET")
    assert.equal(req.headers.has("range") || req.headers.has("if-none-match"), false)
    const bytes = key in overrides ? overrides[key] : asset(key)
    if (bytes == null) return new Response("missing", { status: 404 })
    return new Response(bytes, { headers: {
      "content-type": key.endsWith(".json") ? "application/json" : "text/html",
      "access-control-allow-origin": "*", etag: '"static"', "last-modified": live.observedAt,
    } })
  }
  return {
    request: new Request("https://calllint.com" + p, opts), env: { ASSETS: { fetch } },
    next: async () => new Response(null, { status: 405 }),
  }
}

async function at(days: number, check: () => Promise<void>) {
  const saved = Date.now
  Date.now = () => snapshot + DAY * days
  try { await check() } finally { Date.now = saved }
}

it("keeps the production routes and the bake's two boundaries", () => {
  const routes = JSON.parse(file("_routes.json"))
  assert(routes.include.includes("/install/mcp-registry/*"))
  assert(routes.include.includes("/trust/*"))
  assert(routes.include.includes("/v1/public/*"))
  assert.deepEqual(routes.exclude, [])
  const { cadenceDays: c, agingMultiple: m } = index.resolutionPolicy
  assert.equal(state(c), "FRESH")
  assert.equal(state(c + 1), "AGING")
  assert.equal(state(c * m), "AGING")
  assert.equal(state(c * m + 1), "STALE")
  assert.throws(() => age("invalid", snapshot))
  assert.throws(() => age(live.observedAt, snapshot - 1))
})

it("recomputes only unsealed time fields, retaining the weakest measured axis", () => {
  const input = structuredClone(index)
  const observed = input.entries.find((e: any) => e.canonicalName === slug)
  observed.resolution.basis.push({ axis: "evidence-resolution", at: new Date(snapshot - DAY * 26).toISOString(), ageDays: 26 })
  const projected = JSON.parse(projectIndex(JSON.stringify(input), snapshot + DAY * 8))
  const changed = projected.entries.find((e: any) => e.canonicalName === slug)
  assert.equal(changed.freshness.state, "AGING")
  assert.equal(changed.resolution.status, "STALE")
  assert.equal(changed.resolution.basis.at(-1).ageDays, 34)
  assert.equal(projected.bakedAt, input.bakedAt)
  for (const [i, entry] of projected.entries.entries()) {
    const old = input.entries[i]
    if (old.status !== "baked" || old.freshness?.state === "TIMELESS") assert.deepEqual(entry, old)
    assert.deepEqual(entry.identity, old.identity)
    assert.equal(entry.verdict, old.verdict)
    assert.equal(entry.pageDigest, old.pageDigest)
    assert.equal(entry.resolution?.nextRequiredResolution, old.resolution?.nextRequiredResolution)
  }
})

it("revalidates index and Partner API against current age without breaking CORS or HEAD", async () => {
  for (const endpoint of ["/trust/index.json", "/v1/public/resources/" + slug]) {
    const handler = endpoint.startsWith("/trust") ? trust : api
    const read = (etag: string, method = "GET") => handler(ctx(endpoint, { method, headers: { "if-none-match": etag } }))
    let tag = ""
    await at(0, async () => {
      const res = await read('"static"')
      assert.equal(res.status, 200)
      tag = res.headers.get("etag")!
      assert(tag && tag !== '"static"')
      await res.text()
      assert.equal((await read(tag)).status, 304)
    })
    await at(58, async () => {
      const res = await read(tag)
      assert.equal(res.status, 200)
      assert.equal(res.headers.get("access-control-allow-origin"), "*")
      assert(!res.headers.has("last-modified"))
      const body = await res.json()
      const item = body.entries ? body.entries.find((e: any) => e.canonicalName === slug) : body
      assert.equal(item.pageDigest, live.pageDigest)
      assert.equal(item.freshness.ageDays, 58)
      assert.equal(item.freshness.state, "STALE")
      const head = await read(tag, "HEAD")
      assert.equal(head.headers.get("etag"), res.headers.get("etag"))
      assert.equal(await head.text(), "")
    })
  }
})

it("retains the exact contract and actions within the allowed window, with a server-side age", async () => {
  for (const d of [0, 7, 8, 21]) await at(d, async () => {
    const res = await install(ctx(json))
    assert.equal(await res.text(), contract)
    assert.equal(res.headers.get("x-calllint-freshness"), d <= 7 ? "FRESH" : "AGING")
    const html = await (await install(ctx(path))).text()
    assert(html.includes("Snapshot from " + live.observedAt.slice(0, 10)))
    assert.equal(html.includes("weekly refresh is overdue"), d > 7)
    assert.equal(html.replace(/<p class="install-value-line" data-freshness-state="[^"]+">[^<]+<\/p>/, ""), asset(path))
  })
})

it("stops stale actions and contracts even on Range or conditional requests", async () => {
  for (const p of [path, json]) {
    let tag = ""
    await at(7, async () => {
      const res = await install(ctx(p))
      tag = res.headers.get("etag")!
      await res.text()
    })
    await at(22, async () => {
      const res = await install(ctx(p, { headers: { range: "bytes=0-512", "if-none-match": tag } }))
      assert.equal(res.status, 503)
      assert.equal(res.headers.get("cache-control"), "no-store")
      const text = await res.text()
      assert(text.includes("/trust/" + slug))
      assert.doesNotMatch(text, /--apply|calllint:\/\/|PREPARE_LOCALLY|contractDigest|data-copy/)
      const head = await install(ctx(p, { method: "HEAD" }))
      assert.equal(head.status, 503)
      assert.equal(await head.text(), "")
    })
  }
})

it("fails closed on missing, invalid, expired or mismatched metadata, and retains real absences", async () => {
  await at(0, async () => {
    const expired = JSON.parse(contract)
    expired.contract.expiresAt = live.observedAt
    for (const bytes of [null, "{", contract.replace(slug, "mcp-registry/other"), JSON.stringify(expired)]) {
      assert.equal((await install(ctx(path, {}, { [json]: bytes }))).status, 503)
    }
    assert.equal((await install(ctx(path, {}, { [path]: null }))).status, 404)
    assert.equal((await install(ctx(path, { method: "POST" }))).status, 405)
    assert.equal((await trust(ctx("/trust/index.json", {}, { "/trust/index.json": "{}" }))).status, 503)
  })
})

it("matches the bundled install inventory to both files in every published directory", () => {
  const lookup = JSON.parse(file("trust/lookup-index.json"))
  const published = lookup.entries.filter((e: any) => e.installUrl).map((e: any) => {
    assert.equal(e.installUrl, "/install/" + e.canonicalName + "/")
    assert.equal(e.contractUrl, e.installUrl + "index.json")
    return e.canonicalName
  })
  const root = new URL("../public/install/mcp-registry/", import.meta.url)
  const actual = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => {
    const files = readdirSync(new URL(d.name + "/", root))
    assert.ok(files.includes("index.html") && files.includes("index.json"), d.name)
    return "mcp-registry/" + d.name
  })
  assert.deepEqual(published.sort(), actual.sort())
})

it("keeps absent addresses at 404 even with old assets, redirects or a failed read", async () => {
  const gone = "/install/mcp-registry/absent.example-withdrawn"
  for (const method of ["GET", "HEAD"]) {
    for (const suffix of ["", "/", "/index.html", "/index.json"]) {
      const p = gone + suffix
      for (const status of [200, 308, 404, 0]) {
        const input = ctx(p, { method })
        input.env.ASSETS.fetch = async () => {
          if (!status) throw new Error("asset unavailable")
          if (status === 308) return Response.redirect("https://calllint.com" + path, status)
          return new Response(status === 404 ? "normal 404" : "--apply", { status })
        }
        const res = await install(input)
        assert.equal(res.status, 404)
        assert.equal(res.headers.get("location"), null)
        const body = await res.text()
        assert.doesNotMatch(body, /--apply|calllint:\/\/|contractDigest/)
        if (method === "HEAD") assert.equal(body, "")
        else if (status === 404) assert.equal(body, "normal 404")
        else if (suffix === "/index.json") assert.equal(JSON.parse(body).code, "not_found")
      }
    }
  }
})

it("canonicalizes a listed directory without serving actions or hiding a failed read", async () => {
  for (const method of ["GET", "HEAD"]) {
    const res = await install(ctx(path.slice(0, -1) + "?a=1", { method }))
    assert.equal(res.status, 308)
    assert.equal(res.headers.get("location"), path + "?a=1")
    assert.equal(await res.text(), "")
    const input = ctx(path, { method })
    input.env.ASSETS.fetch = async () => { throw new Error("asset unavailable") }
    assert.equal((await install(input)).status, 503)
  }
})
