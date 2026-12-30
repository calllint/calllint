// Run on a fresh runner with only the protected base checked out. No deps,
// PR code, remote commands, issue text or artifact downloads in this job.
import { pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
const repo = 'calllint/calllint'
const branch = 'trust-ingest/registry-refresh'
const required = ['ci','agent-integration-smoke','distribution-smoke','security-boundary',
  'evidence-fixtures','public-facts-consistency','schema-compatibility','calllint']
const hash = x=>/^[0-9a-f]{40}$/.test(x)
function requireThat(ok, reason) { if (!ok) throw new Error('HOLD — '+reason) }

export function validatePR(pr, tree, ctx) {
  requireThat(pr.number === ctx.number && pr.state === 'open' && !pr.draft &&
    pr.merged === false && pr.commits === 1 && pr.user?.login === 'saintl1022' &&
    pr.head.repo?.full_name === repo && pr.head.ref === branch && pr.head.sha === ctx.head &&
    pr.base.repo?.full_name === repo && pr.base.ref === 'main' && pr.base.sha === ctx.base &&
    pr.labels.length===2 && ['automated','trust-ingest'].every(name=>pr.labels.some(l=>l.name===name)) &&
    !pr.requested_reviewers.length && !pr.requested_teams.length && pr.review_comments===0 && pr.comments===0 &&
    pr.auto_merge == null, 'PR identity, scope or review state changed')
  requireThat(tree.sha===ctx.head && tree.tree?.sha===ctx.tree && tree.parents?.length===1 &&
    tree.parents[0].sha===ctx.base, 'candidate differs from scheduled output')
}

export function checks(page, ctx) {
  const runs = page.workflow_runs
  requireThat(runs.length === page.total_count && runs.length < 100, 'incomplete workflow list')
  const found = new Set()
  for (const r of runs) {
    const p=r.pull_requests?.find(x=>x.number===ctx.number)
    requireThat(r.event==='pull_request' && r.head_sha===ctx.head && r.head_branch===branch &&
      r.head_repository?.full_name===repo && p?.head.sha===ctx.head && p?.base.sha===ctx.base,
      'unexpected run or base revision')
    if (r.status!=='completed') return false
    requireThat(r.conclusion==='success', 'unsuccessful PR workflow')
    found.add(r.path)
  }
  return required.every(x=>found.has('.github/workflows/'+x+'.yml'))
}

export async function promote(env, api, sleep=wait) {
  const ctx = {head:env.REFRESH_HEAD, base:env.GITHUB_SHA, number:Number(env.REFRESH_PR), tree:env.REFRESH_TREE}
  requireThat(env.GITHUB_REPOSITORY===repo && env.GITHUB_REF==='refs/heads/main' &&
    env.GITHUB_EVENT_NAME==='schedule' && env.GITHUB_RUN_ATTEMPT==='1' && env.REFRESH_READY==='true' &&
    [ctx.head,ctx.base,ctx.tree].every(hash) && Number.isSafeInteger(ctx.number) && ctx.number>0,
    'only a newly scheduled, verified main run qualifies')
  const path='pulls/'+ctx.number
  const tree=await api('git/commits/'+ctx.head)
  const list='actions/runs?event=pull_request&head_sha='+ctx.head+'&per_page=100'
  for(let i=0; i<60; i++) {
    if (i) await sleep(30000)
    const pr=await api(path)
    validatePR(pr,tree,ctx)
    if (!checks(await api(list),ctx)) continue
    if (pr.mergeable == null || pr.mergeable_state==='unknown') continue
    requireThat(pr.mergeable===true && pr.mergeable_state==='clean','GitHub is not reporting clean mergeability')
    requireThat((await api(path+'/reviews?per_page=1')).length===0,'review activity needs a maintainer')
    const live=await api('branches/main')
    requireThat(live.protected===true && live.commit.sha===ctx.base &&
      live.protection?.required_status_checks?.contexts?.includes('build-and-test'),
      'base changed or build-and-test protection missing')
    const last=await api(path)
    validatePR(last,tree,ctx)
    requireThat(last.mergeable && last.mergeable_state==='clean' && checks(await api(list),ctx),
      'final check changed')
    requireThat((await api(path+'/reviews?per_page=1')).length===0,'late review activity')
    const out=await api(path+'/merge',{sha:ctx.head,merge_method:'squash'})
    requireThat(out.merged===true && hash(out.sha),'no confirmed merge')
    const merged=await api('git/commits/'+out.sha)
    requireThat(merged.parents?.length===1 && merged.parents[0].sha===ctx.base &&
      merged.tree?.sha===ctx.tree,'merged revision differs, inspect deployment')
    return out.sha
  }
  throw new Error('HOLD — missing or pending checks after 30 minutes')
}

async function request(path, body) {
  const token=body?process.env.TRUST_BOT_PAT:process.env.GITHUB_TOKEN
  requireThat(token && (!body || /^pulls\/[1-9]\d*\/merge$/.test(path)),'missing token or unexpected write')
  const res=await fetch('https://api.github.com/repos/'+repo+'/'+path,{
    method:body?'PUT':'GET', redirect:'error', signal:AbortSignal.timeout(20000),
    headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined,
  })
  requireThat(res.ok,'GitHub API returned '+res.status+' on '+path)
  return res.json()
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log('Verified merge',await promote(process.env,request))
