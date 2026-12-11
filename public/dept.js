'use strict';
// ===== Department / Office portal (+ shared requisition view) =====
const sigStat = (r, k) => r.sigs && r.sigs[k] ? pill('Signed', 'green') : pill('Pending', 'gray');
function reqDetail(r, noSigCard) {
  const sg = v => v ? (v === 'e-sign' ? '<i style="font-family:cursive;font-size:20px">e-signed ✓</i>' : `<img src="${v}" style="max-height:56px">`) : '<span class="mu">Not signed</span>';
  return card(`<div style="text-align:center"><b style="color:var(--g)">NAGA COLLEGE FOUNDATION, INC.</b><br><b>STUDENT ASSISTANT REQUISITION FORM</b><br><small>Rev. 00 · June 1, 2019</small></div>`) +
    (noSigCard ? '' : card(`<h2>SASP Committee Approval</h2><div class="grid g5">${META.signers.map(([k, l]) => `<div class="signer"><small>${esc(l)}</small>${sigStat(r, k)}</div>`).join('')}</div>`)) +
    card(`<h2>1. Request Details</h2><div class="kv"><div><small>Department / Office</small><b>${esc(r.department)}</b></div><div><small>Date</small><b>${dt(r.date)}</b></div><div><small>Immediate Head / Supervisor</small><b>${esc(r.head)}</b></div><div><small>Date needed</small><b>${dt(r.date_needed)}</b></div><div><small>Position title</small><b>${esc(r.position_title)}</b></div><div><small>No. of personnel needed</small><b>${r.personnel}</b></div></div>`) +
    card(`<h2>2. Details</h2><div class="f"><div><small>Reason / Justification for the need</small><br>${esc(r.reason)}</div><div><small>Personal specifications</small><br>${esc(r.specs) || '—'}</div><div><small>Requirements / Skills taken</small><br>${esc(r.skills) || '—'}</div><div><small>Remarks / Action taken</small><br>${esc(r.decision_remarks) || '<span class="mu">Filled by reviewing office</span>'}</div></div>`) +
    card(`<h2>3. Signatures</h2><div class="grid g2"><div class="sig"><small>Requested by: Head</small><br>${sg(r.head_sig)}<br><b>${esc(r.head)}</b></div><div class="sig"><small>Attested by: Division Head</small><br>${sg(r.div_sig)}<br><b>${esc(r.div_head)}</b></div></div>${r.has_file ? `<p>📄 Scanned signed form: <a target="_blank" href="/api/files/requisition/${r.id}">View file</a></p>` : ''}`);
}
P.department.dashboard = async () => {
  const s = await api('/dept/summary');
  return head('Dashboard', esc(ME.dept_name) + ' · Student assistant requisitions', '<a class="btn" href="#/create">Create Requisition</a>') +
    `<div class="grid g5" style="margin-bottom:16px">${stat('Draft / needs action', s.draft)}${stat('Pending', s.pending)}${stat('Approved', s.approved)}${stat('Rejected', s.rejected)}${stat('Filled slots', s.filled + ' of ' + s.slots)}</div>` +
    info('Requisitions go to SASP first, then to OSA. OSA notifies your department of approval or rejection by email or formal letter.') +
    card(`<h2>Recent requisitions</h2>${reqTable(s.recent)}`);
};
const reqTable = items => tbl(['Date', 'Position', 'No. Needed', 'Date Needed', 'Status', ''], items.map(r => [dt(r.date), esc(r.position_title || '—'), r.personnel || '—', dt(r.date_needed), reqPill(r.status), `<a class="btn o sm" href="#/requisition/${r.id}">View</a>`]), 'No requisitions yet.');
P.department.requisitions = async () => {
  const { items } = await api('/requisitions'), t = ST.dreq || 'all';
  const f = { all: () => true, draft: r => ['draft', 'returned'].includes(r.status), sub: r => ['submitted', 'under_sasp'].includes(r.status), fwd: r => r.status === 'forwarded', approved: r => r.status === 'approved', rejected: r => r.status === 'rejected' }[t];
  return head('My Requisitions', '', '<a class="btn" href="#/create">Create Requisition</a>') + tabs([['all', 'All'], ['draft', 'Draft'], ['sub', 'Submitted to SASP'], ['fwd', 'Forwarded to OSA'], ['approved', 'Approved'], ['rejected', 'Rejected']], t, 'dreq') + card(reqTable(items.filter(f)));
};
P.department.requisition = async id => {
  const { req: r } = await api('/requisitions/' + id);
  const act = ['draft', 'returned'].includes(r.status) ? `<a class="btn" href="#/create/${r.id}">${r.status === 'returned' ? 'Edit & Resubmit' : 'Continue editing'}</a>` : '';
  return head(`Requisition: ${esc(r.position_title)}`, `${esc(r.department)} · ${reqPill(r.status)}`, act) + (r.return_reason ? info('<b>Returned by SASP:</b> ' + esc(r.return_reason), 'warn') : '') + (r.status === 'rejected' ? info('<b>Rejected:</b> ' + esc(r.decision_remarks), 'err') : '') + (r.status === 'approved' ? info('Approved. Approved slots are open for placement by OSA.') : '') + reqDetail(r);
};
// create / edit
P.department.create = async id => {
  after(drawSigs); ST.reqId = id ? +id : null; ST.sig = { head: '', div: '' }; ST.scan = '';
  let r = { department: ME.dept_name, head: nm(ME), div_head: '', personnel: 1, date: new Date().toISOString().slice(0, 10), sigs: {} };
  if (id) { r = (await api('/requisitions/' + id)).req; if (!['draft', 'returned'].includes(r.status)) return info('This requisition can no longer be edited.', 'warn'); ST.sig = { head: r.head_sig || '', div: r.div_sig || '' }; ST.scan = r.has_file ? 'attached' : ''; }
  return head('Create Requisition', 'Digital copy of the official paper form. Fill it out, then submit to SASP for initial review.') + (r.return_reason ? info('<b>Returned by SASP:</b> ' + esc(r.return_reason), 'warn') : '') +
    card(`<div style="text-align:center"><b style="color:var(--g)">NAGA COLLEGE FOUNDATION, INC.</b><br><b>STUDENT ASSISTANT REQUISITION FORM</b><br><small>Rev. 00 · June 1, 2019</small></div>`) +
    card(`<h2>SASP Committee Approval</h2>${info('If the Chairperson signature is missing, OSA treats the request as rejected. SASP signs after you submit.', 'warn')}<div class="grid g5">${META.signers.map(([k, l]) => `<div class="signer"><small>${esc(l)}</small>${sigStat(r, k)}</div>`).join('')}</div>`) +
    `<form id="rf" data-form="reqSubmit"><div class="card"><h2>1. Request Details</h2><div class="f f2">${fld('Department / Office *', 'department', r.department, 'required')}${fld('Date', 'date', r.date, 'readonly', 'date')}${fld('Immediate Head / Supervisor *', 'head', r.head, 'required')}${fld('Date needed *', 'date_needed', r.date_needed, 'required', 'date')}${fld('Position title *', 'position_title', r.position_title, 'required placeholder="e.g. Laboratory Assistant"')}${fld('No. of personnel needed *', 'personnel', r.personnel, 'required min="1"', 'number')}</div></div>
    <div class="card"><h2>2. Details</h2><div class="f"><div><label>Reason / Justification for the need *</label><textarea name="reason" required>${esc(r.reason)}</textarea></div><div><label>Personal specifications</label><textarea name="specs">${esc(r.specs)}</textarea></div><div><label>Requirements / Skills taken</label><textarea name="skills">${esc(r.skills)}</textarea></div><div><label>Remarks / Action taken</label><textarea disabled placeholder="Filled by reviewing office"></textarea></div></div></div>
    <div class="card"><h2>3. Signatures</h2><div class="grid g2"><div class="sig"><small>Requested by: Head (Signature over printed name)</small><div id="sg-head" style="min-height:44px;margin:6px 0"></div><div class="row" style="justify-content:center"><label class="btn o sm" style="margin:0">Upload signature<input type="file" accept="image/*" hidden data-chg="sigUp" data-w="head"></label><button type="button" class="btn o sm" data-act="esign" data-w="head">E-sign</button></div></div>
    <div class="sig"><small>Attested by: Division Head (Signature over printed name)</small><div id="sg-div" style="min-height:44px;margin:6px 0"></div><div class="row" style="justify-content:center"><label class="btn o sm" style="margin:0">Upload signature<input type="file" accept="image/*" hidden data-chg="sigUp" data-w="div"></label><button type="button" class="btn o sm" data-act="esign" data-w="div">E-sign</button></div></div></div>
    <div class="f f2" style="margin-top:12px">${fld('Head printed name', 'head2', r.head, 'readonly')}${fld('Division Head printed name *', 'div_head', r.div_head, 'required placeholder="e.g. Dr. Lourdes P. Villanueva"')}</div>
    <div class="row" style="margin-top:12px;justify-content:space-between;border:1px solid var(--bd);border-radius:10px;padding:10px 14px"><span>📄 Or upload a scanned signed form (PDF/JPG, max 10 MB) <span id="scanst" class="mu">${ST.scan ? '— attached ✓' : ''}</span></span><input type="file" accept=".pdf,.jpg,.jpeg,.png" data-chg="scanUp" style="width:auto"></div></div>
    <div class="right"><button type="button" class="btn o" data-act="saveReq">Save as Draft</button><button class="btn">Submit to SASP</button></div></form>`;
};
function drawSigs() { for (const [w, el] of [['head', 'sg-head'], ['div', 'sg-div']]) { const e = document.getElementById(el); if (!e) continue; const v = ST.sig[w]; e.innerHTML = v ? (v === 'e-sign' ? '<i style="font-family:cursive;font-size:22px">e-signed ✓</i>' : `<img src="${v}" style="max-height:56px">`) : '<span class="mu">No signature yet</span>'; } }
A.esign = t => { ST.sig[t.dataset.w] = 'e-sign'; drawSigs(); };
C.sigUp = async (t) => { ST.sig[t.dataset.w] = await resizeImg(t.files[0], 300); drawSigs(); };
const reqVals = () => { const v = Object.fromEntries(new FormData($('#rf'))); delete v.head2; v.head_sig = ST.sig.head; v.div_sig = ST.sig.div; if (ST.reqId) v.id = ST.reqId; return v; };
async function persistReq(action) { const v = reqVals(); v.action = action; const r = await api('/requisitions', 'POST', v); ST.reqId = r.id; return r; }
A.saveReq = async () => { await persistReq('draft'); toast('Draft saved', 'ok'); };
F.reqSubmit = async () => { await persistReq('submit'); toast('Requisition submitted to SASP', 'ok'); go('#/requisitions'); };
C.scanUp = async t => { const f = t.files[0]; if (!f) return; await persistReq('draft'); await api(`/requisitions/${ST.reqId}/file`, 'POST', { name: f.name, data: await rd(f) }); ST.scan = 'attached'; $('#scanst').textContent = '— attached ✓'; toast('Scanned form attached', 'ok'); };

P.department.assigned = async () => { const { items } = await api('/dept/assigned'); return head('Assigned SAs', 'Student assistants officially assigned to your office.') + card(tbl(['Student', 'Course / Year', 'Position', 'Trainer', 'Placement date', 'Email'], items.map(x => [esc(nm(x)), `${esc(x.course)} · ${esc(x.year_level)}`, esc(x.title), esc(x.trainer), dt(x.placed_at), esc(x.email)]), 'No student assistants assigned yet.')); };
P.department.attendance = async () => { const { items } = await api('/dept/attendance'); return head('Attendance Records', 'Daily Time-In / Time-Out of new student assistants, sent by OSA.') + card(tbl(['Student', 'Date', 'Time-In', 'Time-Out', 'Status'], items.map(x => [esc(nm(x)), dt(x.date), esc(x.time_in), esc(x.time_out || '—'), pill(x.status, x.status === 'Complete' ? 'green' : 'amber')]), 'No attendance records received yet.')); };
