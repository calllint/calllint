import { age, currentResponse, state, unavailable } from "../../edge/observation.js"

interface Ctx {
  request: Request
  env: { ASSETS: { fetch: (input: string) => Promise<Response> } }
  next: () => Promise<Response>
}

// This boundary controls publication of an install action, never the recorded
// verdict. Keep the historical Trust Page available for review even when stale.
export async function onRequest({ request, env, next }: Ctx): Promise<Response> {
  const head = request.method === "HEAD"
  if (!head && request.method !== "GET") return next()
  const url = new URL(request.url)
  try {
    // Read full, unconditional bytes from this deployment. Do not forward
    // Range/If-* headers or let a previous day's 304 skip the time check.
    const asset = await env.ASSETS.fetch(url.href)
    if (asset.status !== 200) return head ? new Response(null, asset) : asset
    const path = decodeURIComponent(url.pathname)
    const match = /^\/install\/(mcp-registry\/[a-zA-Z0-9._-]+)\/(index\.json|index\.html)?$/.exec(path)
    if (!match) throw new Error("Unexpected install asset")
    const slug = match[1]
    const json = match[2] === "index.json"
    const sibling = new URL("/install/" + slug + "/index.json", url.origin)
    const contract = json ? asset : await env.ASSETS.fetch(sibling.href)
    if (contract.status !== 200) throw new Error("Missing install metadata")
    const bytes = await contract.text()
    const doc = JSON.parse(bytes)
    if (doc.schema !== "calllint.agent-adoption-contract.v1" || doc.subject.canonicalSlug !== slug || doc.subject.canonicalName !== slug)
      throw new Error("Mismatched install metadata")
    const { generatedAt, expiresAt, contractDigest } = doc.contract
    const now = Date.now()
    const days = age(generatedAt, now)
    const freshness = state(days)
    const expired = expiresAt !== null && !(typeof expiresAt === "string" && Date.parse(expiresAt) > now)
    const headers = new Headers(asset.headers)
    headers.set("x-calllint-freshness", freshness)
    headers.set("x-calllint-observed-at", generatedAt)
    if (freshness === "STALE" || expired) {
      const trust = "/trust/" + slug
      const body = json
        ? JSON.stringify({ code: "install_refresh_required", observedAt: generatedAt, trustPageUrl: trust })
        : `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Installation paused · CallLint</title><link rel="stylesheet" href="/styles/tokens.css">
<main><h1>Installation paused</h1><p>This snapshot from ${generatedAt.slice(0, 10)} UTC needs a new check before you install.</p>
<p><a href="${trust}">Review the historical scan</a></p></main></html>`
      return new Response(head ? null : body, {
        status: 503,
        headers: {
          "cache-control": "no-store", "access-control-allow-origin": "*", "x-content-type-options": "nosniff",
          "content-type": (json ? "application/json" : "text/html") + "; charset=utf-8",
          "x-calllint-freshness": freshness, "x-calllint-observed-at": generatedAt,
        },
      })
    }

    // Preserve the exact contract bytes, including its sealed version and digest.
    if (json) return await currentResponse(request, bytes, headers)
    const html = await asset.text()
    const marker = '<section class="install-disposition" aria-label="Disposition">'
    if (!html.includes(marker) || !/^sha256:[0-9a-f]{64}$/.test(contractDigest) || !html.includes(contractDigest))
      throw new Error("Unrecognized install page")
    const note = freshness === "AGING" ? " The weekly refresh is overdue. Recheck the source before installing." : ""
    const label = `<p class="install-value-line" data-freshness-state="${freshness}">Snapshot from ${generatedAt.slice(0, 10)} UTC (${days} day${days === 1 ? "" : "s"} ago).${note}</p>`
    return await currentResponse(request, html.replace(marker, marker + label), headers)
  } catch {
    const failure = unavailable()
    return head ? new Response(null, failure) : failure
  }
}
