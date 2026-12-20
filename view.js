'use strict';
(function(root){
// Presentational only. Send real engine results to paint(). Bind actions outside this file.
const el = id => document.getElementById(id);
const actions = {review:'Ready for review',clarify:'Ask for details',hold:'Approval on hold',block:'Do not reply',archive:'No reply needed'};
const kinds = {offer:'Paid offer',inquiry:'Rate inquiry',gift:'Gifting',spam:'Promotion',suspicious:'Suspicious',unknown:'Unclear request'};
const palette = [['#dce5fc','#283f77'],['#fee5cf','#873c26'],['#e4e5d0','#526016'],['#f5e1ee','#71365d'],['#d4e9e6','#165746'],['#ebdfd0','#653c28']];
const terms = {fee:'Creator fee',deliverable:'Deliverable',due:'Due date',usage:'Usage rights',exclusivity:'Exclusivity',brand:'Brand'};
function stamp(text,field,raw) {
  const root=el('mail'), pos=raw ? text.indexOf(raw):-1;
  root.replaceChildren();
  if(pos<0) root.textContent=text;
  else {
    const mark=document.createElement('mark');
    mark.textContent=raw;
    root.append(text.slice(0,pos),mark,text.slice(pos+raw.length));
    if(mark.offsetTop>root.clientHeight-38) root.scrollTop=mark.offsetTop-50;
    else root.scrollTop=0;
  }
  for(const b of el('fields').children) b.setAttribute('aria-pressed',String(b.dataset.key===field && pos>=0));
}
function paint(rows,index){
  const s=rows[index], r=s.result, fields=el('fields'), list=el('list');
  el('count').textContent=rows.length; list.replaceChildren();
  rows.forEach((entry,i)=>{
    const {subject,result:q}=entry;
    const row=el('item').content.firstElementChild.cloneNode(true);
    const name=q.terms.brand || subject || 'Untitled';
    row.dataset.i=i; row.setAttribute('aria-current',String(i===index));
    const av=row.querySelector('.avatar');
    av.textContent=name.trim().slice(0,1).toUpperCase();
    const [bg,fg]=palette[Array.from(name).reduce((n,c)=>n+c.charCodeAt(0),0)%palette.length]; av.style.background=bg; av.style.color=fg;
    row.querySelector('b').textContent=name;
    row.querySelector('small').textContent=q.terms.brand?subject:kinds[q.kind];
    setState(row.querySelector('.state'),entry);
    list.append(row);
  });
  const selected=list.children[index];
  const area=list.getBoundingClientRect(), loc=selected.getBoundingClientRect();
  if(loc.right>area.right||loc.left<area.left) list.scrollLeft+=loc.left-area.left-3;
  if(loc.bottom>area.bottom||loc.top<area.top) list.scrollTop+=loc.top-area.top-3;
  el('kind').textContent=kinds[r.kind]; el('subject').textContent=s.subject || 'Untitled';
  el('verdict').dataset.tone=r.decision;el('action').textContent=actions[r.decision];
  el('reason').textContent=r.reason;
  el('sign').setAttribute('d',r.decision==='review'?'M7 11l3 3 5-6':'M11 6v6m0 2v2');
  fields.replaceChildren();
  for(const [key,label] of Object.entries(terms)){
    const val=r.terms[key], b=el('term').content.firstElementChild.cloneNode(true);
    b.querySelector('small').textContent=label;b.querySelector('b').textContent=val||'Not stated';
    b.dataset.key=key;b.disabled=!val;
    if(!val) b.querySelector('svg').remove();
    b.onclick=()=>stamp(s.body,key,val);fields.append(b);
  }
  const highlight=r.flags.includes('perpetual')?'usage':r.flags.includes('exclusivity')?'exclusivity':'fee';
  stamp(s.body,highlight,r.terms[highlight]);
  el('draft').value=r.draft===null?'':s.text;
  el('draft').placeholder=r.draft===null?'No draft created. '+r.reason:'Write a reply';
  syncDraft(s);
}
function isApproved(s){
  const a=s.approval;
  return s.stage==='approved' && !!a && typeof s.id==='string' && s.id!=='' &&
    Number.isInteger(s.version) && a.id===s.id && a.version===s.version &&
    a.text===s.text && !!s.text?.trim() && s.result.draft!==null &&
    ['review','clarify'].includes(s.result.decision);
}
function setState(tag,s){
  const rejected=s.stage==='rejected';
  tag.dataset.tone=rejected?'archive':s.result.decision;
  tag.textContent=isApproved(s)?'Approved locally':rejected?'Rejected':actions[s.result.decision];
}
// Pass the current row after updating text, clearing approval and resetting stage on input.
function syncDraft(s){
  const r=s.result, noDraft=r.draft===null, rejected=s.stage==='rejected';
  const frozen=!['review','clarify'].includes(r.decision), approved=isApproved(s);
  setState(el('list').querySelector('[aria-current="true"] .state'),s);
  el('draft').disabled=noDraft||rejected;
  el('restore').hidden=noDraft||rejected;
  el('reject').hidden=noDraft;
  el('reject').textContent=rejected?'Restore':'Reject';
  el('approve').textContent=frozen?'Approval locked':approved?'Copy draft':'Approve draft';
  el('approve').disabled=frozen||rejected||noDraft||!s.text?.trim();
  el('status').textContent=rejected?'Draft rejected':approved?'Approved locally · Nothing sent':frozen?'Review only · Nothing sent':'Local only · Nothing sent';
}
root.DealDeskView={paint,syncDraft};
})(window);
