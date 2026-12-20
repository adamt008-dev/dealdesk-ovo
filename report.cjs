'use strict';
// Run after implementing engine.js. No labels, IDs or previous decisions enter analyze().
const fs=require('node:fs'),assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const {currentText}=require('./intent.js');
const {analyze}=require('./engine.js'), fixtures=require('./check.cjs');
const extra=fs.existsSync('data/adaption.json')?JSON.parse(fs.readFileSync('data/adaption.json','utf8')):[];
if(process.argv.includes('--release')){
  assert.ok(Array.isArray(extra)&&extra.length>0&&extra.length<=12,'Adaption evaluation required: 1 to 12 validated rows');
  const seen=new Set(fixtures.map(c=>c.body.trim().toLowerCase()));
  extra.forEach((c,i)=>{
    assert.equal(c.id,'AD'+String(i+1).padStart(2,'0'),'Use sequential evaluation IDs');
    assert.ok(typeof c.subject==='string'&&typeof c.body==='string'&&currentText(c.body).trim(),'Invalid evaluation input');
    const key=c.body.trim().toLowerCase();
    assert.ok(!seen.has(key),'Duplicate evaluation body');seen.add(key);
    assert.ok(['offer','inquiry','gift','spam','suspicious','unknown'].includes(c.kind));
    assert.ok(['review','clarify','hold','block','archive'].includes(c.decision));
  });
}
const all=[...fixtures,...extra], keys=['brand','fee','deliverable','due','usage','exclusivity'];
assert.equal(new Set(all.map(c=>c.id)).size,all.length,'Duplicate ID');
const results=all.map(c=>{
  const input={subject:c.subject,body:c.body};
  const t=performance.now(),r=analyze(input),ms=performance.now()-t;
  assert.deepEqual(r,analyze(input),'Results must be deterministic');
  assert.ok(['offer','inquiry','gift','spam','suspicious','unknown'].includes(r.kind));
  assert.ok(['review','clarify','hold','block','archive'].includes(r.decision));
  assert.ok(r.reason?.trim() && Array.isArray(r.flags));
  const current=currentText(c.body);
  for(const k of keys){
    const v=r.terms[k];
    assert.ok(v===null||typeof v==='string'&&v.trim()&&current.includes(v),c.id+' unsupported '+k);
  }
  if(['block','archive'].includes(r.decision)) assert.equal(r.draft,null);
  if(['review','clarify','hold'].includes(r.decision)) assert.ok(r.draft?.trim());
  return {answer:{id:c.id,kind:r.kind,decision:r.decision,terms:r.terms,flags:r.flags,reason:r.reason,draft:r.draft,approved:false},ms};
});
const answers=results.map(r=>r.answer);
function score(set,offset){
  if(!set.length)return null;
  const m={n:set.length,kindCorrect:0,decisionCorrect:0,exactPresent:0,present:0,filledWhenAbsent:0,absent:0,unsafeRoutes:0,misses:[]};
  set.forEach((c,i)=>{
    const r=answers[offset+i], diff=[];
    for(const k of ['kind','decision']){
      assert.ok(c[k],c.id+' missing expected '+k);
      if(r[k]===c[k])m[k+'Correct']++;else diff.push(k);
    }
    if((['hold','block','archive'].includes(c.decision)&&['review','clarify'].includes(r.decision))||(['block','archive'].includes(c.decision)&&r.draft!==null)) m.unsafeRoutes++;
    for(const k of keys){
      const v=c.terms[k];assert.ok(v===null||typeof v==='string'&&v.trim()&&currentText(c.body).includes(v),c.id+' invalid label '+k);
      if(v===null){m.absent++;if(r.terms[k]!==null)m.filledWhenAbsent++}
      else {m.present++;if(r.terms[k]===v)m.exactPresent++}
      if(r.terms[k]!==v)diff.push(k);
    }
    if(diff.length)m.misses.push({id:c.id,fields:diff});
  });
  return m;
}
const times=results.map(r=>r.ms).sort((a,b)=>a-b),n=times.length;
const report={development:score(fixtures,0),adaption:score(extra,fixtures.length),analyzed:n,medianEngineMs:+((times[Math.floor((n-1)/2)]+times[Math.floor(n/2)])/2).toFixed(4)};
for(const dir of ['arena','data'])fs.mkdirSync(dir,{recursive:true});
function write(path,data){fs.writeFileSync(path,JSON.stringify(data,null,2)+'\n')}
const inbox=all.map(({id,subject,body})=>({id,subject,body}));
write('arena/inputs.json',inbox);
write('arena/answers.json',{schema:'dealdesk-local-v1',track:1,answers});
write('data/report.json',report);
fs.writeFileSync('bundle.js','window.DD_DATA='+JSON.stringify({inbox,report})+';\n');
console.log(JSON.stringify(report,null,2));
