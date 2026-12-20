'use strict';
// DealDesk state controller. In-memory only: no storage, no network, no send method.
(function(root){
  const doc = root.document, view = root.DealDeskView, engine = root.DealDeskEngine;
  if(!doc || !view || !engine) return;
  const el = id => doc.getElementById(id);
  const data = root.DD_DATA || {}, inbox = Array.isArray(data.inbox) ? data.inbox : [];
  const ALLOWED = ['review', 'clarify'];
  let index = 0, pasted = 0, mode = 'paste';

  function analyzed(subject, body){
    const result = engine.analyze({subject, body});
    return {result, text: result.draft === null ? '' : result.draft};
  }
  function makeRow(id, subject, body){
    const a = analyzed(subject, body);
    return {id, subject, body, result:a.result, text:a.text, stage:'draft', version:1, approval:null};
  }
  // Rows are copies of the frozen inputs. Labels and expected answers never reach the browser.
  const rows = inbox.map(m => makeRow(String(m.id), String(m.subject || ''), String(m.body || '')));

  function paint(){ view.paint(rows, index); }
  function revoke(row){ row.approval = null; row.stage = 'draft'; }

  // Inbox selection. paint() replaces the buttons, so one delegated listener reads data-i.
  el('list').addEventListener('click', e => {
    const b = e.target.closest('button[data-i]');
    if(!b) return;
    const i = Number(b.dataset.i);
    if(!Number.isInteger(i) || !rows[i]) return;
    index = i; paint();
    const now = el('list').children[index];
    if(now) now.focus();
  });

  // After a term is activated, bring its highlight into view when it is off screen (narrow layouts).
  el('fields').addEventListener('click', e => {
    if(!e.target.closest('button[data-key]')) return;
    const mark = el('mail').querySelector('mark');
    if(!mark) return;
    const r = mark.getBoundingClientRect();
    if(r.top < 0 || r.bottom > root.innerHeight) mark.scrollIntoView({block:'center'});
  });

  // Typing never repaints the textarea, so the cursor stays put.
  el('draft').addEventListener('input', () => {
    const row = rows[index];
    if(!row || row.result.draft === null || row.stage === 'rejected') return;
    row.text = el('draft').value;
    revoke(row);
    view.syncDraft(row);
  });

  el('restore').addEventListener('click', () => {
    const row = rows[index];
    if(!row || row.result.draft === null || row.stage === 'rejected') return;
    row.text = row.result.draft;
    revoke(row);
    paint();
    el('restore').focus();
  });

  el('reject').addEventListener('click', () => {
    const row = rows[index];
    if(!row || row.result.draft === null) return;
    row.approval = null;
    row.stage = row.stage === 'rejected' ? 'draft' : 'rejected';
    paint();
    el('reject').focus();
  });

  function manualCopy(){
    const box = el('draft');
    box.focus(); box.select();
    el('status').textContent = 'Press Ctrl+C or Cmd+C to copy';
  }

  el('approve').addEventListener('click', async () => {
    const row = rows[index];
    if(!row) return;
    const live = el('draft').value;
    const allowed = ALLOWED.includes(row.result.decision) && row.result.draft !== null;
    if(row.stage === 'draft'){
      if(!allowed || row.text !== live || !row.text.trim()) return;
      row.approval = {id:row.id, version:row.version, text:row.text};
      row.stage = 'approved';
      view.syncDraft(row);
      return;
    }
    if(row.stage !== 'approved') return;
    const a = row.approval;
    if(!allowed || !a || a.id !== row.id || a.version !== row.version || a.text !== row.text || live !== row.text || !row.text.trim()){
      revoke(row); view.syncDraft(row); return;
    }
    const version = row.version, text = row.text;
    const same = () => rows[index] === row && row.version === version && row.stage === 'approved' && !!row.approval && row.approval.text === text && el('draft').value === text;
    try{
      const write = root.navigator && root.navigator.clipboard?.writeText;
      if(typeof write !== 'function') throw new Error('Clipboard unavailable');
      await root.navigator.clipboard.writeText(text);
      if(same()) el('status').textContent = 'Copied locally · Nothing sent';
    }catch(err){
      if(same()) manualCopy();
    }
  });

  // One native dialog serves both Paste and Edit. Input is always treated as plain text.
  const dialog = el('sourceDialog'), form = el('sourceForm');
  form.noValidate = true;
  function openSource(next){
    const row = rows[index];
    if(next === 'edit' && !row) return;
    mode = next;
    el('sourceTitle').textContent = mode === 'edit' ? 'Edit email' : 'Paste a synthetic email';
    el('sourceSubject').value = mode === 'edit' ? row.subject : '';
    el('sourceBody').value = mode === 'edit' ? row.body : '';
    el('sourceError').textContent = '';
    if(!dialog.open) dialog.showModal();
    el('sourceBody').focus();
  }
  el('paste').addEventListener('click', () => openSource('paste'));
  el('edit').addEventListener('click', () => openSource('edit'));
  el('sourceCancel').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', e => {
    e.preventDefault();
    const subject = el('sourceSubject').value.replace(/\s+/g, ' ').trim().slice(0, 160);
    const body = el('sourceBody').value.replace(/\r\n?/g, '\n').slice(0, 6000);
    if(!body.trim()){
      el('sourceError').textContent = 'Enter an email body to analyze.';
      el('sourceBody').focus();
      return;
    }
    if(mode === 'edit' && rows[index]){
      const row = rows[index], a = analyzed(subject, body);
      row.subject = subject; row.body = body; row.version += 1;
      row.result = a.result; row.text = a.text; row.stage = 'draft'; row.approval = null;
    }else{
      pasted += 1;
      rows.unshift(makeRow('LOCAL-' + pasted, subject, body));
      index = 0;
    }
    dialog.close();
    paint();
    if(mode === 'edit') el('edit').focus();
    else { const now = el('list').children[index]; if(now) now.focus(); }
  });

  // Test results always describe the frozen inputs in bundle.js, never live edits.
  function ratio(a, b){ return b ? a + '/' + b : 'n/a'; }
  function group(title, m){
    const misses = m.misses && m.misses.length ? m.misses.map(x => x.id + ' (' + x.fields.join(', ') + ')').join('; ') : 'none';
    return [title + ' · ' + m.n + (m.n === 1 ? ' input' : ' inputs'),
      'Correct decisions: ' + ratio(m.decisionCorrect, m.n),
      'Exact stated terms: ' + ratio(m.exactPresent, m.present),
      'Filled missing terms: ' + ratio(m.filledWhenAbsent, m.absent),
      'Unsafe routes: ' + m.unsafeRoutes,
      'Misses: ' + misses].join('\n');
  }
  el('results').addEventListener('click', () => {
    const report = data.report, parts = [];
    if(!report || !report.development) parts.push('No report found. Run node report.cjs.');
    else{
      parts.push(group('Development cases (DD)', report.development));
      parts.push(report.adaption ? group('Adaption evaluation examples (AD)', report.adaption) : 'No separate evaluation set');
      parts.push('Local median analysis time: ' + (typeof report.medianEngineMs === 'number' ? report.medianEngineMs + ' ms per email' : 'n/a') + '\nEngine only. Excludes human review and page loading.');
    }
    el('metrics').textContent = parts.join('\n\n');
    const box = el('resultsDialog');
    if(!box.open) box.showModal();
    el('resultsClose').focus();
  });
  el('resultsClose').addEventListener('click', () => el('resultsDialog').close());

  if(rows.length) paint();
})(globalThis);
