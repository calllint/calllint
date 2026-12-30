// Only run from the checked-out, protected base. Never import code from a PR.
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual as same } from 'node:util'

export const snapshot = 'packages/trust-index/snapshots/official-mcp-registry.json'
const trust = 'apps/web/public/trust/index.json'
const exact = new Set([
  snapshot, trust, 'apps/web/public/trust/lookup-index.json', 'apps/web/public/trust/sitemap.xml',
  'apps/web/public/.well-known/calllint.json',
  ...['evidence-snapshot', 'adoption-index'].map(x => 'packages/trust-index/snapshots/' + x + '.json'),
  ...['adoption-contracts', 'lookup-index'].map(x => 'packages/calllint-mcp/src/data/' + x + '.json'),
  ...['gate-A-consistency', 'human-five-second-test', 'presentation-lock', 'presentation-plane-audit',
    'preview-snapshot'].map(x => 'artifacts/phase-2.4/' + x + '.json'),
])
const namePattern = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/
export function generated(path) {
  return exact.has(path) ||
    /^apps\/web\/public\/trust\/mcp-registry\/[A-Za-z0-9][A-Za-z0-9._-]*\.(html|json)$/.test(path) ||
    /^apps\/web\/public\/install\/mcp-registry\/[A-Za-z0-9][A-Za-z0-9._-]*\/index\.(html|json)$/.test(path)
}

function byKey(rows, key) {
  const out = new Map()
  for (const row of rows) {
    const v = row[key]
    if (typeof v !== 'string' || v.length > 240 || !namePattern.test(v) || out.has(v))
      throw new Error('Unexpected or duplicate registry identity')
    out.set(v, row)
  }
  return out
}

// Keep lifecycle evidence separate from the ADR acknowledgement. Never
// auto-acknowledge a missing name or publish the registry's free-text message.
export function lookupURL(name) {
  if (!namePattern.test(name)) throw new Error('Bad name')
  return 'https://registry.modelcontextprotocol.io/v0.1/servers?search=' +
    encodeURIComponent(name) + '&version=latest&include_deleted=true&limit=100'
}
export function classify(name, payload, previous, current) {
  const matches = payload.servers.filter(x => x.server?.name === name)
  if (payload.metadata?.nextCursor || matches.length !== 1) return 'ambiguous or absent'
  const x = matches[0], meta = x._meta?.['io.modelcontextprotocol.registry/official']
  const version = x.server.version, date = meta?.statusChangedAt
  if (meta?.isLatest !== true || !['deleted','deprecated'].includes(meta.status) ||
      typeof version !== 'string' || !/^[a-z0-9.+_-]{1,100}$/i.test(version) ||
      !/^\d{4}-\d\d-\d\dT[0-9:.]+Z$/.test(date) ||
      !(Date.parse(date) > Date.parse(previous) && Date.parse(date) <= Date.parse(current)))
    return 'unconfirmed, investigate'
  return [meta.status, version, date].join(' / ')
}

async function query(name, oldTime, newTime) {
  try {
    const res = await fetch(lookupURL(name), { redirect:'error', signal:AbortSignal.timeout(8000) })
    if (!res.ok) return 'registry HTTP ' + res.status
    const chunks = []
    let size = 0
    for await (const chunk of res.body) {
      if ((size += chunk.length) > 2_000_000) return 'response too large'
      chunks.push(chunk)
    }
    return classify(name, JSON.parse(Buffer.concat(chunks).toString('utf8')), oldTime, newTime)
  } catch { return 'unavailable' }
}

// Only plain, strictly increasing releases qualify. Ranges, tags and
// pre-release schemes need a maintainer who understands the source registry.
function advanced(from, to) {
  const plain = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/
  if (typeof from!=='string' || typeof to!=='string' || !plain.test(from) || !plain.test(to)) return false
  const a=from.split('.').map(Number), b=to.split('.').map(Number)
  const i=a.findIndex((n,i)=>n!==b[i])
  return i>=0 && b[i]>a[i]
}

export function review(before, after, oldIndex, index, raw, now = Date.now()) {
  const prev = byKey(before.entries,'name'), next = byKey(after.entries,'name')
  const a = byKey(oldIndex.entries,'canonicalName'), b = byKey(index.entries,'canonicalName')
  const lost = [...prev.keys()].filter(n => !next.has(n))
  const reasons = new Set()
  const hold = s => reasons.add(s)
  if (before.schema !== 'calllint.trust-snapshot.v0' || before.schema !== after.schema ||
      before.source !== 'official-mcp-registry' || before.source !== after.source ||
      before.endpoint !== after.endpoint || before.count !== prev.size || after.count !== next.size ||
      next.size !== 500 || prev.size !== next.size || lost.length ||
      !next.has('io.github.calllint/calllint')) hold('registry membership or source changed')
  const when = Date.parse(after.fetchedAt)
  if (!(when > Date.parse(before.fetchedAt) && when <= now && now - when <= 86400000) ||
      index.bakedAt !== after.fetchedAt || oldIndex.bakedAt !== before.fetchedAt)
    hold('time or snapshot mismatch')
  if (a.size !== b.size || oldIndex.baked !== index.baked || oldIndex.incomplete !== index.incomplete ||
      !same(oldIndex.resolutionPolicy,index.resolutionPolicy) ||
      [...b.keys()].filter(x=>x.startsWith('mcp-registry/')).length !== next.size)
    hold('index coverage or policy changed')
  const changed = [], details=[]
  for (const [name, item] of next) {
    const prior = prev.get(name)
    if (!prior || same(prior,item)) continue
    // Version and publication time may advance. No other source field,
    // package identifier, invocation parameter, endpoint or description may change.
    const stable = ({version, publishedAt, packages, ...rest}) =>
      ({...rest, packages:packages.map(({version, ...pkg})=>pkg)})
    if (item.status !== 'active' || !same(stable(prior),stable(item))) hold('registry configuration changed')
    if (!advanced(prior.version,item.version) ||
        !/^\d{4}-\d\d-\d\dT[0-9:.]+Z$/.test(item.publishedAt) ||
        !(Date.parse(item.publishedAt)>Date.parse(prior.publishedAt) &&
          Date.parse(item.publishedAt)<=when) ||
        item.packages.some((p,i)=>p.version!==prior.packages[i]?.version &&
          !advanced(prior.packages[i]?.version,p.version))) hold('unverified version or publication change')
  }
  for (const [key, value] of b) {
    const prior = a.get(key)
    const differs=!prior || prior.verdict !== value.verdict || prior.status !== value.status ||
        !same(prior.identity,value.identity)
    const safeChanged=prior?.artifactDigest !== value.artifactDigest && value.verdict === 'SAFE'
    if (differs || safeChanged) {
      const label=v=>['SAFE','REVIEW','UNKNOWN','BLOCK'].includes(v?.verdict)?v.verdict:v?'incomplete':'absent'
      details.push([key,label(prior)+' → '+label(value),
        prior && !same(prior.identity,value.identity)?'identity changed':'',
        safeChanged?'new SAFE artifact':''].filter(Boolean).join(' · '))
    }
    if (differs) {
      hold('verdict, coverage or identity change')
      changed.push(key)
    }
    if (!key.startsWith('mcp-registry/') || value.status !== 'baked') {
      if (!same(prior,value)) hold('fixture or incomplete entry changed')
      continue
    }
    const r=value.resolution
    if (r?.status!=='FRESH' || r.lastSuccessfulResolution!==index.bakedAt ||
        r.cadenceDays!==7 || Date.parse(r.nextRequiredResolution)!==when+7*86400000 ||
        !same(r.blockingUnknowns,[]) ||
        !same(r.basis?.map(x=>x.axis).sort(),['evidence-resolution','source-observation']) ||
        !r.basis.every(x=>x.at===index.bakedAt && x.ageDays===0))
      hold('evidence resolution degraded')
    if (!['SAFE','REVIEW','UNKNOWN','BLOCK'].includes(value.verdict) ||
        value.observedAt !== index.bakedAt || value.freshness?.state !== 'FRESH' ||
        !value.artifactDigest || !value.identity?.subjectId || !value.identity?.identityDigest)
      hold('missing current evidence')
    if (safeChanged) hold('changed artifact carrying a SAFE verdict')
  }
  // git diff --cached --raw -z --no-renames. Only ordinary file
  // modifications are eligible. New/deleted files, links and mode changes stop here.
  const fields = raw.split('\0')
  if (fields.pop() !== '' || !fields.length || fields.length % 2) hold('invalid change list')
  for (let i=0; i<fields.length; i+=2)
    if (!/^:100644 100644 [0-9a-f]+ [0-9a-f]+ M$/.test(fields[i]) || !generated(fields[i+1]??''))
      hold('non-routine file change')
  if (![snapshot,trust].every(p=>fields.includes(p))) hold('snapshot or index not updated')
  return { lost, changed, details, reasons:[...reasons], ready:!reasons.size }
}

export async function plan() {
  const temp = mkdtempSync(join(tmpdir(),'calllint-refresh-'))
  const env = {...process.env, GIT_INDEX_FILE:join(temp,'index')}
  const git = (...args)=>execFileSync('git',args,{encoding:'utf8',env,maxBuffer:16*1024*1024})
  try {
    git('read-tree','HEAD')
    git('add','-A','--','.')
    const previous = p=>JSON.parse(git('show','HEAD:'+p))
    const current = p=>JSON.parse(git('show',':'+p))
    const before=previous(snapshot), after=current(snapshot)
    const result=review(before,after,previous(trust),current(trust),
      git('diff','--cached','--raw','--no-renames','-z','HEAD'))
    const stop=new Date(Date.parse(before.fetchedAt)+22*86400000).toISOString()
    const lines=['### Registry refresh review', '',
      'Base '+git('rev-parse','HEAD').trim(), '',
      'Current snapshot '+new Date(before.fetchedAt).toISOString()+' · installation pause from '+stop+' if unchanged.', '',
      result.ready ? 'Routine data candidate. CI and branch checks remain mandatory.' :
        'HOLD for maintainer review — '+result.reasons.join(', '),
      '', 'Departures '+result.lost.length+' · changed or new index decisions '+result.changed.length, '']
    for (const name of result.lost.slice(0,40)) {
      const outcome=await query(name,before.fetchedAt,after.fetchedAt)
      const v=before.entries.find(x=>x.name===name)?.version
      const old=typeof v==='string' && /^[a-z0-9.+_-]{1,100}$/i.test(v)?v:'see snapshot'
      lines.push('- ['+name+']('+lookupURL(name)+') — previous '+old+' · '+outcome)
    }
    if (result.lost.length>40) lines.push('Review full diff. Registry lookups limited to 40.')
    if (result.details.length) lines.push('', '#### Changed decisions, identities and SAFE artifacts', '',
      ...result.details.map(x=>'- '+x))
    lines.push('', 'No removal is approved by this report.', '')
    appendFileSync(process.env.GITHUB_STEP_SUMMARY,lines.join('\n'))
    appendFileSync(process.env.GITHUB_OUTPUT,'ready='+result.ready+'\ntree='+git('write-tree').trim()+'\n')
    console.log(result.ready?'Routine candidate':'Review required',result.reasons)
  } finally { rmSync(temp,{force:true,recursive:true}) }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await plan()
