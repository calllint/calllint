// Compare the immutable fields of the deployed index with the checked-out
// artifact. Never resolve a publisher URL or send credentials to the site.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'

// One release only. A removed publisher can legitimately reappear in a later bake.
// The old incomplete entry had no published install contract or Trust Page.
export async function verifyDecember(expected, obtain) {
  if (expected.bakedAt !== '2026-12-28T16:27:26.000Z') return
  const entries = new Map(expected.entries.map(e => [e.canonicalName, e]))
  const removed = [
    'agency.ottobot-licensed-house-painters', 'ai.agentgates-mcp', 'ai.augmentev-paseo',
    'ai.bolthub-mcp', 'ai.boolsai-signals', 'ai.creationloop-creationloop',
    'ai.dinglebear-apprise-rmcp', 'ai.dinglebear-arcane-rmcp', 'ai.dinglebear-cortex-rmcp',
    'ai.dinglebear-gotify-rmcp', 'ai.dinglebear-synapse-rmcp', 'ai.dinglebear-tailscale-rmcp',
    'ai.dinglebear-unifi-rmcp', 'ai.dinglebear-unraid-rmcp', 'ai.dinglebear-yarr-mcp',
    'ai.dinglebear-ytdl-rmcp', 'ai.djwizard-tvwizard', 'ai.draconic-market-intelligence',
  ]
  // Use the canonical directory URL. An index.html redirect is not a 404.
  // Keep requests sequential and release unused response bodies immediately.
  for (const slug of removed) {
    const name = 'mcp-registry/' + slug
    assert.ok(!entries.has(name), 'unexpected retained entry ' + name)
    for (const path of ['/install/' + name + '/', '/install/' + name + '/index.json', '/trust/' + name + '.json']) {
      const res = await obtain(path, 404)
      await res.body?.cancel()
      assert.equal(res.status, 404, 'expected removal at ' + path)
      assert.ok(!res.redirected, 'unexpected redirect at ' + path)
    }
  }
  for (const slug of ['ai.callmcp-server', 'ai.certscore-mcp', 'ai.elfa-mcp']) {
    const name = 'mcp-registry/' + slug
    const entry = entries.get(name)
    assert.equal(entry?.status, 'baked', name)
    assert.equal(entry.verdict, 'REVIEW', name)
    const page = await (await obtain('/trust/' + name + '.json')).json()
    assert.equal(page.schema, 'calllint.trust-page.v0', name)
    for (const key of ['canonicalName', 'artifactDigest', 'pageDigest', 'observedAt', 'verdict'])
      assert.equal(page[key], entry[key], 'Trust ' + key + ' differs for ' + name)
    const install = await (await obtain('/install/' + name + '/index.json')).json()
    assert.equal(install.schema, 'calllint.agent-adoption-contract.v1', name)
    assert.equal(install.contract.generatedAt, expected.bakedAt, name)
    assert.equal(install.subject.canonicalName, name, name)
    assert.equal(install.subject.artifactDigest, entry.artifactDigest, name)
    assert.equal(install.publicObservation.verdict, 'REVIEW', name)
  }
}

export async function verify(origin, expected, read, get=fetch, now=Date.now()) {
  assert.match(origin, /^https:\/\/(?:[0-9a-f]+\.calllint-www\.pages\.dev|calllint\.com)$/)
  async function obtain(path, status=200) {
    const res=await get(origin+path,{redirect:'error',signal:AbortSignal.timeout(15000),cache:'no-store'})
    assert.equal(res.status,status,'unexpected HTTP status for '+path)
    return res
  }
  const index=await (await obtain('/trust/index.json')).json()
  assert.equal(index.schema,expected.schema)
  assert.equal(index.bakedAt,expected.bakedAt)
  assert.equal(index.entries.length,expected.entries.length)
  const days=Math.floor((now-Date.parse(expected.bakedAt))/86400000)
  assert.ok(days>=0)
  const state=days>21?'STALE':days>7?'AGING':'FRESH'
  let selected
  for (const [i,e] of expected.entries.entries()) {
    const got=index.entries[i]
    for (const k of ['canonicalName','verdict','pageDigest','artifactDigest','status','observedAt'])
      assert.equal(got[k],e[k],k+' differs at '+i)
    if(!e.canonicalName.startsWith('mcp-registry/') || e.status!=='baked') continue
    selected??=e
    assert.equal(got.freshness.ageDays,days)
    assert.equal(got.freshness.state,state)
  }
  assert.ok(selected && /^mcp-registry\/[a-zA-Z0-9._-]+$/.test(selected.canonicalName))
  const name=selected.canonicalName
  const api=await (await obtain('/v1/public/resources/'+name)).json()
  assert.equal(api.freshness.ageDays,days)
  assert.equal(api.pageDigest,selected.pageDigest)
  const path='/install/'+name+'/'
  const code=state==='STALE'?503:200
  const page=await obtain(path,code), data=await obtain(path+'index.json',code)
  assert.equal(page.headers.get('x-calllint-freshness'),state)
  assert.equal(data.headers.get('x-calllint-freshness'),state)
  const html=await page.text()
  if(code===200){
    assert.ok(html.includes('data-freshness-state="'+state+'"'))
    assert.ok((await data.text())===read(path+'index.json'),'served installation contract differs')
    await verifyDecember(expected,obtain)
  } else {
    assert.doesNotMatch(html,/--apply|calllint:\/\//)
    assert.equal((await data.json()).code,'install_refresh_required')
  }
  return state
}

export async function both(origins,check,pause=sleep) {
  const results=await Promise.allSettled(origins.map(async url=>{
    for(let n=0;n<6;n++) {
      try {return await check(url)}
      catch (err) {if(n===5)throw err;await pause(5000*(n+1))}
    }
  }))
  const failed=results.filter(x=>x.status==='rejected')
  if(failed.length) throw new AggregateError(failed.map(x=>x.reason),'Trust delivery verification failed')
  if(results.some(x=>x.value==='STALE')) throw Error('Stale snapshot. Install pause verified, review the open refresh.')
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const read=path=>readFileSync('apps/web/public'+path,'utf8')
  const expected=JSON.parse(read('/trust/index.json'))
  await both([process.env.DEPLOY_URL,'https://calllint.com'],async url=>{
    const state=await verify(url,expected,read)
    console.log('Verified public Trust response',url,expected.bakedAt,state)
    return state
  })
}
