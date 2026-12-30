// Display-only projections for Pages. Importing the scanner into the edge runtime
// is prohibited (ADR 0046). The tests compare this mirror with both bake calculators.
const DAY = 86_400_000
const CADENCE_DAYS = 7
const AGING_MULTIPLE = 3

function instant(iso: string): number {
  const t = Date.parse(iso)
  if (typeof iso !== "string" || !Number.isFinite(t) || new Date(t).toISOString() !== iso)
    throw new Error("Invalid observation time")
  return t
}

export function age(iso: string, now: number): number {
  const delta = now - instant(iso)
  if (!Number.isFinite(delta) || delta < 0) throw new Error("Clock precedes observation")
  return Math.floor(delta / DAY)
}

export function state(days: number, cadence = CADENCE_DAYS) {
  if (cadence !== CADENCE_DAYS) throw new Error("Unsupported cadence")
  return days <= cadence ? "FRESH" : days <= cadence * AGING_MULTIPLE ? "AGING" : "STALE"
}

interface Observation {
  observedAt: string
  freshness?: { state: string; basis: string; cadenceDays: number; ageDays: number | null }
  resolution?: { status: string; cadenceDays: number; basis: { at: string; ageDays: number }[] }
}

// Only the unsigned observation age and the ages of measured axes can change.
// In particular bakedAt, deadlines, publication age at bake, digests, verdict,
// UNKNOWN, unassessed entries and timeless fixtures retain their original meaning.
export function project(entry: Observation, now: number, days = (iso: string) => age(iso, now)) {
  const f = entry.freshness
  if (f && f.basis !== "fixture-anchor") {
    if (f.basis !== "snapshot-fetchedAt") throw new Error("Unrecognized basis")
    f.ageDays = days(entry.observedAt)
    f.state = state(f.ageDays, f.cadenceDays)
  }
  const r = entry.resolution
  if (r) {
    for (const axis of r.basis) axis.ageDays = days(axis.at)
    if (!r.basis.length) r.status = "UNKNOWN"
    else if (r.status !== "UNKNOWN") r.status = state(Math.max(...r.basis.map(a => a.ageDays)), r.cadenceDays)
  }
}

export function projectIndex(text: string, now: number) {
  const index = JSON.parse(text) as { schema: string; entries: Observation[] }
  if (index.schema !== "calllint.trust-index.v0" || !Array.isArray(index.entries))
    throw new Error("Unrecognized Trust Index")
  // Nearly all entries share a snapshot instant. Parse each instant only once.
  const ages = new Map<string, number>()
  const days = (iso: string) => {
    if (!ages.has(iso)) ages.set(iso, age(iso, now))
    return ages.get(iso)!
  }
  for (const entry of index.entries) project(entry, now, days)
  return JSON.stringify(index)
}

export function unavailable(): Response {
  return Response.json({ code: "freshness_unavailable" }, {
    status: 503,
    headers: { "cache-control": "no-store", "access-control-allow-origin": "*", "x-content-type-options": "nosniff" },
  })
}

// Conditional requests must validate the representation served today, never
// the unchanged asset ETag. Keep the asset's CORS and other security headers.
export async function currentResponse(request: Request, body: string, source: ConstructorParameters<typeof Headers>[0]): Promise<Response> {
  const headers = new Headers(source)
  for (const key of ["last-modified", "accept-ranges", "content-length", "content-range", "content-encoding", "age", "digest"])
    headers.delete(key)
  const bytes = new TextEncoder().encode(body)
  const digest = await crypto.subtle.digest("SHA-256", bytes)
  const tag = '"sha256:' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("") + '"'
  headers.set("etag", tag)
  headers.set("cache-control", "public, max-age=0, must-revalidate")
  if (request.headers.get("if-none-match") === tag) return new Response(null, { headers, status: 304 })
  return new Response(request.method === "HEAD" ? null : bytes, { headers })
}
