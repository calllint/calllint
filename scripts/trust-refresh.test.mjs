import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { review, classify, lookupURL, generated, snapshot } from './trust-refresh-review.mjs'
import { promote, checks } from './trust-refresh-merge.mjs'
const clock = Date.parse('2026-12-28T00:00:00Z')
const prev = new Date(clock-604800000).toISOString(), now = new Date(clock).toISOString()
const idx='apps/web/public/trust/index.json'
const raw=[snapshot,idx].map(path=>':100644 100644 aabbcc1 aabbcc2 M\0'+path+'\0').join('')
const names=Array.from({length:500},(_,i)=>i===0?'io.github.calllint/calllint':'org.example/tool-'+i)
function fixtures() {
  const before={schema:'calllint.trust-snapshot.v0',source:'official-mcp-registry', endpoint:'https://registry.modelcontextprotocol.io/v0/servers',count:names.length,
    fetchedAt:prev,entries:names.map(name=>({name,version:'1.0.0',publishedAt:prev,status:'active',
      packages:[{identifier:'test',version:'1.0.0'}],remotes:[]}))}
  const after={...structuredClone(before),fetchedAt:now}
  const a={bakedAt:prev,entries:names.map(name=>({canonicalName:'mcp-registry/'+name.replace('/','-'),status:'baked',
    verdict:'REVIEW',artifactDigest:'d',identity:{subjectId:name,identityDigest:'i',identityStatus:'PROVISIONAL'},
    freshness:{state:'FRESH'},observedAt:prev}))}
  const b={...structuredClone(a),bakedAt:now}
  for(const item of b.entries) {
    item.observedAt=now
    item.resolution={status:'FRESH',lastSuccessfulResolution:now,blockingUnknowns:[],cadenceDays:7,
      nextRequiredResolution:new Date(clock+604800000).toISOString(),
      basis:['evidence-resolution','source-observation'].map(axis=>({axis,at:now,ageDays:0}))}
  }
  return [before,after,a,b,raw,clock]
}
test('same inventory and stable observation allow a routine refresh',()=>{
  assert.deepEqual(review(...fixtures()).reasons,[])
  assert.equal(generated('apps/web/public/install/mcp-registry/io.example-tool/index.json'),true)
  for(const p of ['.github/workflows/ci.yml','apps/web/public/install/mcp-registry/../index.html',
    'apps/web/public/install/mcp-registry/demo/main.js','scripts/gate-s0.ts','adrs/0104.md'])
    assert.equal(generated(p),false)
})
test('an otherwise stable release needs strictly increasing versions and publication time',()=>{
  const args=fixtures()
  const item=args[1].entries[2]
  item.version=item.packages[0].version='1.0.10'
  item.publishedAt=now
  assert.deepEqual(review(...args).reasons,[])
  for(const version of ['latest','^2.0.0','1.0.0-rc1','0.9.9','01.9.0']) {
    item.packages[0].version=version
    assert.equal(review(...args).ready,false)
  }
})
test('holds membership, risk, identity, publication and tree changes',()=>{
  for(const mutate of [
    x=>x[1].entries[1].name='org.example/new',
    x=>x[1].entries[1].remotes.push({url:'https://example.invalid'}),
    x=>x[3].entries[2].identity.subjectId='new',
    x=>x[3].entries[2].identity.identityDigest='new',
    x=>x[1].entries[2].version='0.9.0',
    x=>x[1].entries[2].publishedAt='2022-01-01T00:00:00Z',
    x=>x[3].entries[2].resolution.status='STALE',
    x=>x[3].entries[2].resolution.basis.pop(),
    x=>x[3].entries[2].resolution.blockingUnknowns.push('source-observation'),
    x=>x[3].entries[2].verdict='SAFE',
    x=>{x[2].entries[2].verdict=x[3].entries[2].verdict='SAFE';x[3].entries[2].artifactDigest='new'},
    x=>x[3].entries[2].freshness.state='STALE',
    x=>x[3].bakedAt=prev,
    x=>x[5]+=86400001,
    x=>x[4]=raw.replace('100644','120000'),
    x=>x[4]=raw.replace(' M',' D'),
    x=>x[4]+=raw.replace(idx,'scripts/gate-s0.ts')
  ]) {const args=fixtures();mutate(args);assert.equal(review(...args).ready,false,String(mutate))}
  const args=fixtures();args[1].entries[2].name=names[1]
  assert.throws(()=>review(...args),/duplicate/)
})
test('only exact official lifecycle evidence within the snapshot interval is classifiable',()=>{
  const name='org.example/tool', meta={isLatest:true,status:'deleted',statusChangedAt:now}
  const item={server:{name,version:'1.1.2'},_meta:{'io.modelcontextprotocol.registry/official':meta}}
  const one=(servers,metadata={})=>classify(name,{servers,metadata},prev,now)
  assert.match(lookupURL(name),/search=org.example%2Ftool&version=latest&include_deleted=true/)
  assert.match(one([item]),/^deleted/)
  meta.status='deprecated'
  assert.match(one([item]),/^deprecated/)
  for(const arr of [[],[item,item],[{...item,server:{name:name+'s'}}]])assert.match(one(arr),/ambiguous/)
  assert.match(one([item],{nextCursor:'more'}),/ambiguous/)
  meta.isLatest=false;assert.match(one([item]),/unconfirmed/)
  meta.isLatest=true;meta.statusChangedAt=prev;assert.match(one([item]),/unconfirmed/)
  meta.statusChangedAt=now;meta.status='active';assert.match(one([item]),/unconfirmed/)
  assert.throws(()=>lookupURL('bad/name?x=1'))
})
const repo='calllint/calllint', branch='trust-ingest/registry-refresh', head='1'.repeat(40),
  base='2'.repeat(40), tree='3'.repeat(40), merged='4'.repeat(40)
function mock(){
  const env={GITHUB_REPOSITORY:repo,GITHUB_EVENT_NAME:'schedule',GITHUB_REF:'refs/heads/main',GITHUB_RUN_ATTEMPT:'1',
    REFRESH_READY:'true',REFRESH_HEAD:head,REFRESH_TREE:tree,REFRESH_PR:'7',GITHUB_SHA:base}
  const pr={state:'open',merged:false,draft:false,mergeable:true,mergeable_state:'clean',commits:1,number:7,comments:0,
    head:{repo:{full_name:repo},sha:head,ref:branch},base:{repo:{full_name:repo},sha:base,ref:'main'},
    user:{login:'saintl1022'},labels:[{name:'automated'},{name:'trust-ingest'}],requested_teams:[],requested_reviewers:[],review_comments:0}
  const runs=['ci','agent-integration-smoke','security-boundary','distribution-smoke','evidence-fixtures',
      'public-facts-consistency','schema-compatibility','calllint'].map(x=>({head_sha:head,event:'pull_request',
      head_branch:branch,head_repository:{full_name:repo},pull_requests:[pr],path:'.github/workflows/'+x+'.yml',
      status:'completed',conclusion:'success'}))
  const live={protected:true,commit:{sha:base},protection:{required_status_checks:{contexts:['build-and-test']}}}
  const record={sha:head,tree:{sha:tree},parents:[{sha:base}]}
  const calls=[],reviews=[]
  let reads=0
  const o={env,pr,runs,live,record,calls,reviews}
  o.api=async(path,body)=>{
    if(body){calls.push([path,body]);return {merged:true,sha:merged}}
    if(path==='git/commits/'+head)return record
    if(path==='git/commits/'+merged)return {...record,sha:merged}
    if(path==='pulls/7'){if(++reads===2)o.race?.();return pr}
    if(path.startsWith('actions/runs?'))return {total_count:runs.length,workflow_runs:runs}
    if(path==='branches/main')return live
    if(path.includes('/reviews'))return reviews
    throw Error('unexpected '+path)
  }
  return o
}
test('only one SHA-bound squash write after all checks pass',async()=>{
  const x=mock()
  assert.equal(await promote(x.env,x.api),merged)
  assert.deepEqual(x.calls,[['pulls/7/merge',{sha:head,merge_method:'squash'}]])
  assert.throws(()=>checks({workflow_runs:x.runs,total_count:101},{number:7,base,head}))
})
test('no write on stale approvals, untrusted branches or unresolved checks',async()=>{
  for(const mutate of [
    x=>x.env.GITHUB_EVENT_NAME='workflow_dispatch',x=>x.env.GITHUB_RUN_ATTEMPT='2',x=>x.env.REFRESH_READY='false',
    x=>x.pr.head.repo.full_name='fork/calllint',x=>x.pr.head.ref='side',x=>x.pr.mergeable_state='blocked',
    x=>x.record.tree.sha=base,x=>x.record.parents.push({sha:head}),x=>x.live.commit.sha=head,
    x=>x.live.protected=false,x=>x.reviews.push({state:'CHANGES_REQUESTED'}),
    x=>x.pr.labels.push({name:'hold'}),x=>x.pr.comments=1,x=>x.runs.pop(),
    x=>x.race=()=>x.reviews.push({state:'CHANGES_REQUESTED'}),
    x=>x.runs[0].conclusion='failure',x=>x.runs[7].conclusion='cancelled',x=>x.runs.shift(),
    x=>x.runs[0].status='queued',x=>x.runs[0].head_sha=base,
    x=>x.race=()=>{x.pr.head.sha=base},x=>x.race=()=>{x.runs[2].conclusion='failure'}
  ]){
    const x=mock();mutate(x)
    await assert.rejects(promote(x.env,x.api,async()=>{}),/HOLD/)
    assert.equal(x.calls.length,0,String(mutate))
  }
})
test('job is scheduled on the protected base and pins its checkout',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/trust-ingest.yml',import.meta.url),'utf8')
  const job=workflow.split('  publish-routine:')[1]
  assert.match(job,/github.event_name == 'schedule'/)
  assert.match(job,/ref: \$\{\{ github.sha \}\}/)
  assert.match(job,/persist-credentials: false/)
  assert.doesNotMatch(job,/pull_request_target|pull_request\.head|checkout@v|contents: write/)
})

import { verify,both } from './verify-trust-delivery.mjs'
test('both hosts must be checked even when installation is already paused',async()=>{
  const seen=[]
  await assert.rejects(both(['deployment','primary'],async url=>{
    seen.push(url);return 'STALE'
  }),/Install pause verified/)
  assert.deepEqual(seen,['deployment','primary'])
})
test('delivery requires exact index, API and current contract on a fixed host',async()=>{
  const origin='https://calllint.com'
  const entry={canonicalName:'mcp-registry/example',observedAt:now,verdict:'REVIEW',pageDigest:'abc',status:'baked',
    freshness:{ageDays:0,state:'FRESH'}}
  const index={schema:'calllint.trust-index.v0',bakedAt:now,entries:[entry]}
  const bytes=()=>'{ "contract":"fixed" }'
  const res=async url=>{
    if(url===origin+'/trust/index.json')return Response.json(index)
    if(url===origin+'/v1/public/resources/'+entry.canonicalName)return Response.json(entry)
    if(url.startsWith(origin+'/install/'+entry.canonicalName+'/'))
      return new Response(url.endsWith('.json')?bytes():'<p data-freshness-state="FRESH">',{headers:{'x-calllint-freshness':'FRESH'}})
    throw Error('unexpected URL')
  }
  await verify(origin,index,bytes,res,clock)
  await assert.rejects(verify('https://example.invalid',index,bytes,res,clock))
  await assert.rejects(verify(origin,index,()=>'',res,clock))
  await assert.rejects(verify(origin,index,bytes,res,clock+28*86400000))
  const other=structuredClone(index);other.entries[0].verdict='SAFE'
  await assert.rejects(verify(origin,other,bytes,res,clock))
})
