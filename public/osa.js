'use strict';
// ===== OSA admin portal =====
const CACHE = {};
P.osa.dashboard = async () => {
  const s = await api('/osa/summary');
  return head('Dashboard', 'Office of Student Affairs · Student Assistant program') +
    `<div class="grid g6" style="margin-bottom:16px">${stat('New applications', s.new)}${stat('Under review', s.review)}${stat('For GTC exam', s.gtc)}${stat('For evaluation', s.eval)}${stat('Pending requisitions', s.pendingReq)}${stat('Placed', s.placed)}</div>` +
    `<div class="grid side2">${card(`<h2>Recent activity</h2>${s.recent.map(r => `<div class="row" style="justify-content:space-between;border-bottom:1px solid #f0f0f0;padding:8px 0"><span>• ${esc(r.title)}</span><small>${dtm(r.created_at)}</small></div>`).join('') || '<p class="mu">No activity yet.</p>'}`)}
    ${card(`<h2>Needs attention</h2>${[['Applications returned for missing documents', s.missingDocs], ['Requisitions missing Chairperson signature', s.missingChair], ['GTC batches awaiting results', s.gtcWaiting]].map(([l, n]) => `<div class="row" style="justify-content:space-between;padding:6px 0"><span>${l}</span>${pill(n, n ? 'amber' : 'gray')}</div>`).join('')}`)}</div>`;
};

// ----- applications -----
P.osa.applications = async () => {
  const { items } = await api('/osa/applications'); CACHE.apps = items; const n = f => items.filter(f).length;
  after(drawApps);
  return head('Student Applications', 'Validate documents, then send applicants to GTC for examination.') +
    `<div class="grid g6" style="margin-bottom:16px">${stat('Total applications', items.length)}${stat('Under review', n(a => ['submitted', 'under_review'].includes(a.status)))}${stat('For GTC exam', n(a => a.status === 'for_gtc'))}${stat('For evaluation', n(a => a.status === 'for_evaluation'))}${stat('Approved', n(a => ['approved', 'placed'].includes(a.status)))}${stat('Rejected', n(a => a.status === 'rejected'))}</div>` +
    card(tabs([['all', 'All'], ['new', 'New'], ['review', 'Under Review'], ['gtc', 'For GTC'], ['eval', 'For Evaluation'], ['approved', 'Approved'], ['rejected', 'Rejected']], ST.atab || 'all', 'atab') +
      `<div class="grid g3" style="margin-bottom:12px"><div><label>Search</label><input data-inp="aFilter" data-f="aq" value="${esc(ST.aq || '')}" placeholder="Search by name or application no."></div><div><label>Course</label><select data-chg="aFilter" data-f="acourse">${opts(META.courses, ST.acourse, 'All courses')}</select></div><div><label>Year level</label><select data-chg="aFilter" data-f="ayear">${opts(YEARS, ST.ayear, 'All years')}</select></div></div><div id="applist"></div>`);
};
C.aFilter = t => { ST[t.dataset.f] = t.value; drawApps(); };
function drawApps() {
  const t = ST.atab || 'all', q = (ST.aq || '').toLowerCase(), c = ST.acourse || '', y = ST.ayear || '';
  const f = { all: () => true, new: a => a.status === 'submitted', review: a => ['under_review', 'returned'].includes(a.status), gtc: a => a.status === 'for_gtc', eval: a => a.status === 'for_evaluation', approved: a => ['approved', 'placed'].includes(a.status), rejected: a => a.status === 'rejected' }[t];
  const rows = CACHE.apps.filter(f).filter(a => !q || (nm(a) + a.app_no).toLowerCase().includes(q)).filter(a => !c || a.course === c).filter(a => !y || a.year_level === y);
  const el = $('#applist'); if (el) el.innerHTML = tbl(['Application No.', 'Student', 'Course', 'Year', 'Submitted', 'Status', 'Action'], rows.map(a => [esc(a.app_no), esc(nm(a)), esc(a.course), esc(a.year_level), dt(a.submitted_at), appPill(a.status), `<button class="btn o sm" data-act="reviewApp" data-id="${a.id}">Review</button>`]), 'No applications match.');
}
A.reviewApp = async t => { const id = t.dataset.id; await api(`/osa/applications/${id}/start`, 'POST'); const { app: a } = await api('/osa/applications/' + id); ST.panelApp = id; openPanel(appPanel(a)); if (a.status === 'under_review' || a.status === 'submitted') { /* list refresh happens on close */ } };
function appPanel(a) {
  const open = ['submitted', 'under_review'].includes(a.status);
  return `<div class="row" style="justify-content:space-between"><h2>${esc(nm(a))}</h2><a data-act="closePanelRefresh">✕ Close</a></div><p class="mu">${esc(a.app_no)} · ${esc(a.course)} · ${esc(a.year_level)} ${appPill(a.status)}</p>
  <div class="kv" style="margin:10px 0"><div><small>Student ID</small><b>${esc(a.student_id)}</b></div><div><small>Contact</small><b>${esc(a.contact)}</b></div><div><small>Email</small><b>${esc(a.email)}</b></div><div><small>Submitted</small><b>${dt(a.submitted_at)}</b></div></div>
  <p>📄 <b>${esc(a.file_name || 'No file')}</b> ${a.has_file ? `· <a href="/api/files/application/${a.id}" target="_blank">Open requirements PDF</a>` : ''}</p>
  <h3 style="margin:14px 0 6px">Document checklist</h3>${tbl(['Required', 'Status'], META.checklist.map((c, i) => [esc(c), open ? `<select data-chg="chk" data-id="${a.id}" data-i="${i}">${opts(['Pending', 'Under Review', 'Verified', 'Not applicable'], a.checklist[i] || 'Pending')}</select>` : chkPill(a.checklist[i])]))}
  ${a.gtc_result ? `<p>GTC: <b>${esc(a.gtc_result)}</b> · ${esc(a.gtc_psych)} · score ${a.gtc_score}</p>` : ''}
  ${open ? `<div style="margin-top:12px"><label>Remarks (required when returning)</label><textarea id="osaRem">${esc(a.osa_remarks || '')}</textarea></div><div class="right"><button class="btn o" data-act="returnApp" data-id="${a.id}">Return: Missing Docs</button><button class="btn" data-act="sendGtc" data-id="${a.id}">Send to GTC for Examination</button></div>` : a.osa_remarks ? `<p><small>OSA remarks</small><br>${esc(a.osa_remarks)}</p>` : ''}`;
}
C.chk = async t => { await api(`/osa/applications/${t.dataset.id}/checklist`, 'POST', { index: +t.dataset.i, status: t.value }); };
A.closePanelRefresh = () => { closePanel(); route(); };
A.sendGtc = async t => { await api(`/osa/applications/${t.dataset.id}/send-gtc`, 'POST', { remarks: $('#osaRem').value }); toast('Sent to GTC', 'ok'); A.closePanelRefresh(); };
A.returnApp = async t => { await api(`/osa/applications/${t.dataset.id}/return`, 'POST', { remarks: $('#osaRem').value }); toast('Returned to student', 'ok'); A.closePanelRefresh(); };

// ----- department requisitions -----
const letterText = (r, d, rem) => `Naga College Foundation, Inc.\nOffice of Student Affairs\n${dt(new Date().toISOString())}\n\nTo: ${r.head}\n${r.department}\n\nRe: Student Assistant Requisition – ${r.position_title} (${r.personnel} personnel)\n\nDear ${r.head},\n\nThis is to inform you that your requisition has been ${d === 'approved' ? 'APPROVED. The approved slots are now open for placement' : 'REJECTED'}.${rem ? '\n\nRemarks: ' + rem : ''}\n\nSincerely,\nOffice of Student Affairs`;
P.osa.requisitions = async id => {
  if (!id) {
    const { items } = await api('/requisitions'), t = ST.oreq || 'all';
    const f = { all: () => true, fwd: r => r.status === 'forwarded', approved: r => r.status === 'approved', rejected: r => r.status === 'rejected', notified: r => ['approved', 'rejected'].includes(r.status) }[t];
    return head('Department Requisitions', 'Requisitions forwarded by SASP for OSA validation and decision.') + tabs([['all', 'All'], ['fwd', 'Forwarded to OSA'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['notified', 'Department Notified']], t, 'oreq') +
      card(tbl(['Date', 'Department / Office', 'Position', 'No. Needed', 'Date Needed', 'Signature check', 'Status', ''], items.filter(f).map(r => [dt(r.date), esc(r.department), esc(r.position_title), r.personnel, dt(r.date_needed), r.sigs.chair ? pill('All signatures complete', 'green') : pill('Chairperson signature missing', 'red'), reqPill(r.status), `<a class="btn o sm" href="#/requisitions/${r.id}">${r.status === 'forwarded' ? 'Review' : 'View'}</a>`]), 'No requisitions yet.'));
  }
  const { req: r } = await api('/requisitions/' + id), chair = !!r.sigs.chair; ST.oreqCur = r; ST.oreqDec = chair ? 'approved' : 'rejected';
  const decide = r.status === 'forwarded' ? card(`<h2>Decision</h2>${chair ? info('All signatures complete. Signature check passed.') : info('Chairperson signature is missing. OSA treats this request as rejected.', 'err')}
    <div class="row"><label class="chk"><input type="radio" name="dec" value="approved" ${chair ? 'checked' : 'disabled'} data-chg="decPrev"> Approve</label><label class="chk"><input type="radio" name="dec" value="rejected" ${chair ? '' : 'checked'} data-chg="decPrev"> Reject</label></div>
    <label style="margin-top:10px">Remarks</label><textarea id="decRem" data-inp="decPrev" placeholder="Optional remarks included in the letter"></textarea><h3 style="margin:12px 0 6px">Letter preview (sent to the department)</h3><div class="letter" id="letter">${esc(letterText(r, ST.oreqDec, ''))}</div>
    <div class="right"><button class="btn" data-act="decideReq" data-id="${r.id}">Send Notification Letter</button></div>`) : r.decision ? info(`<b>${esc(r.decision)}</b> on ${dt(r.decision_date)}. Department notified. ${esc(r.decision_remarks)}`) : '';
  return head('Review: ' + esc(r.position_title), `${esc(r.department)} · ${reqPill(r.status)}`, '<a class="btn o" href="#/requisitions">← Back</a>') + reqDetail(r) + decide;
};
C.decPrev = () => { const d = document.querySelector('[name=dec]:checked'); ST.oreqDec = d ? d.value : ST.oreqDec; $('#letter').textContent = letterText(ST.oreqCur, ST.oreqDec, $('#decRem').value); };
A.decideReq = async t => { const d = document.querySelector('[name=dec]:checked'); const r = await api(`/requisitions/${t.dataset.id}/decide`, 'POST', { decision: d ? d.value : 'rejected', remarks: $('#decRem').value }); toast('Department notified: ' + r.decision, 'ok'); go('#/requisitions'); };

// ----- GTC -----
P.osa.gtc = async () => {
  const g = await api('/osa/gtc'); const sel = ST.gb && g.batches.find(b => b.id === ST.gb) ? ST.gb : (g.batches[0] || {}).id; ST.gb = sel;
  const bd = sel ? await api('/osa/gtc/batches/' + sel) : { items: [] }; CACHE.eligible = g.eligible;
  const waiting = bd.items.filter(a => a.status === 'for_gtc');
  return head('GTC Coordination', 'OSA coordinates examinations with the Guidance Testing Center (GTC). GTC turns results over to OSA.', '<button class="btn" data-act="newBatch">Schedule exam batch</button>') +
    (g.eligible.length ? info(`${g.eligible.length} verified applicant(s) are waiting to be assigned to an exam batch.`, 'warn') : '') +
    card(`<h2>Exam batches</h2>${tbl(['Batch', 'Date', 'Venue', 'Applicants', 'Status', ''], g.batches.map(b => [esc(b.name), dt(b.date), esc(b.venue), b.applicants, pill(b.status, b.status === 'Complete' ? 'green' : 'amber'), `<button class="btn o sm" data-act="pickBatch" data-id="${b.id}">${b.id === sel ? 'Selected' : 'View'}</button>`]), 'No batches scheduled yet.')}`) +
    (sel ? `<div class="grid side2"><div>${card(`<h2>Applicants in ${esc(bd.batch.name)}</h2>${tbl(['Student', 'Psychometric', 'Qualification', 'Result'], bd.items.map(a => [esc(nm(a)), esc(a.gtc_psych || '—'), a.gtc_score ?? '—', a.gtc_result ? pill(a.gtc_result, a.gtc_result === 'Passed' ? 'green' : 'red') : pill('Awaiting', 'gray')]))}`)}</div>
    <div>${card(`<h2>Record GTC Results</h2>${waiting.length ? `<form data-form="gtcResult" class="f"><div><label>Applicant *</label><select name="app_id" required>${opts(waiting.map(a => [a.id, nm(a)]), '', 'Select')}</select></div><div><label>Psychometric result *</label><select name="psych">${opts(['Above Average', 'Average', 'Low Average'])}</select></div>${fld('Qualification score *', 'score', '', 'required min="0" max="100"', 'number')}<div><label>Result *</label><select name="result">${opts(['Passed', 'Failed'])}</select></div>${fld('Date received from GTC *', 'received', new Date().toISOString().slice(0, 10), 'required', 'date')}<button class="btn">Save result</button></form>` : '<p class="mu">No applicants awaiting results in this batch.</p>'}`)}</div></div>` : '');
};
A.pickBatch = t => { ST.gb = +t.dataset.id; route(); };
A.newBatch = () => { const e = CACHE.eligible || []; if (!e.length) throw new Error('No verified applicants are waiting. Send applications to GTC from Student Applications first.'); modal(`<h2>Schedule exam batch</h2><form data-form="newBatch" class="f">${fld('Exam date *', 'date', '', 'required', 'date')}${fld('Venue *', 'venue', 'GTC Testing Room', 'required')}<div><label>Applicants</label>${e.map(a => `<label class="chk"><input type="checkbox" name="a${a.id}" checked> ${esc(nm(a))} <small>${esc(a.app_no)}</small></label>`).join('')}</div><div class="right"><button type="button" class="btn o" data-act="closeModal">Cancel</button><button class="btn">Schedule</button></div></form>`); };
F.newBatch = async v => { const ids = Object.keys(v).filter(k => /^a\d+$/.test(k) && v[k]).map(k => +k.slice(1)); const r = await api('/osa/gtc/batches', 'POST', { date: v.date, venue: v.venue, app_ids: ids }); ST.gb = r.id; closeModal(); toast('Batch scheduled; students notified', 'ok'); route(); };
F.gtcResult = async v => { await api('/osa/gtc/results', 'POST', v); toast('Result saved', 'ok'); route(); };

// ----- evaluation & results -----
P.osa.evaluation = async () => {
  const e = await api('/osa/evaluation'); const cur = e.pending.find(a => a.id === ST.eid) || e.pending[0]; ST.eid = cur ? cur.id : null; ST.evalCur = cur;
  const pend = e.pending.length ? `<div class="row" style="margin-bottom:12px"><small>Awaiting evaluation:</small>${e.pending.map(a => `<button class="btn ${a.id === ST.eid ? '' : 'o'} sm" data-act="pickEval" data-id="${a.id}">${esc(nm(a))}</button>`).join('')}</div>` : '';
  let main = card('<p class="mu">No candidates are waiting for evaluation. Candidates appear here after they pass the GTC examination.</p>');
  if (cur) main = `<div class="grid g2"><div>${card(`<h2>Candidate summary</h2><div class="row"><span class="ava" style="width:56px;height:56px;border-radius:8px">${esc(ini(cur))}</span><div><b style="font-size:16px">${esc(nm(cur))}</b><br><small>${esc(cur.app_no)} · ${esc(cur.course)} · ${esc(cur.year_level)}</small></div></div><h3 style="margin-top:14px">GTC results</h3><div class="kv"><div><small>Psychometric</small><b>${esc(cur.gtc_psych)}</b></div><div><small>Qualification exam</small><b>${cur.gtc_score} · ${esc(cur.gtc_result)}</b></div><div><small>Date received from GTC</small><b>${dt(cur.gtc_received)}</b></div></div>`)}
    ${card(`<h2>Documents and class schedule verification</h2>${tbl(['Item', 'Verified'], META.evalItems.map((x, i) => [esc(x), `<label class="chk"><input type="checkbox" ${cur.eval_checks[i] === 'Verified' ? 'checked' : ''} data-chg="evalChk" data-i="${i}"> ${cur.eval_checks[i] === 'Verified' ? 'Verified' : 'Pending'}</label>`]))}`)}</div>
    <div>${card(`<h2>Email preview <small>(sent to ${esc(cur.email)})</small></h2><div class="letter" id="evprev"></div>`)}${card(`<h2>Final decision</h2><div class="row"><label class="chk"><input type="radio" name="edec" value="Approved" checked data-chg="evPrev"> Approve</label><label class="chk"><input type="radio" name="edec" value="Rejected" data-chg="evPrev"> Reject</label></div><label style="margin-top:10px">Remarks</label><textarea id="evRem" data-inp="evPrev" placeholder="e.g. Meets all requirements. Recommended for placement."></textarea><div class="right"><button class="btn" data-act="sendEval">Send Notification Email</button></div>`)}</div></div>`;
  if (cur) after(C.evPrev);
  return head('Evaluation & Results', 'OSA makes the final candidate evaluation. SASP does not evaluate students.') + pend + main + card(`<h2>Recent decisions</h2>${tbl(['Student', 'GTC', 'Decision', 'Date'], e.decided.map(a => [esc(nm(a)), esc(a.gtc_result || '—'), pill(a.decision, a.decision === 'Approved' ? 'green' : 'red'), dt(a.decision_date)]), 'No decisions yet.')}`);
};
A.pickEval = t => { ST.eid = +t.dataset.id; route(); };
C.evalChk = async t => { await api(`/osa/evaluation/${ST.eid}/verify`, 'POST', { index: +t.dataset.i, value: t.checked }); t.parentElement.lastChild.textContent = t.checked ? ' Verified' : ' Pending'; ST.evalCur.eval_checks[t.dataset.i] = t.checked ? 'Verified' : 'Pending'; };
C.evPrev = () => { const el = $('#evprev'); if (!el || !ST.evalCur) return; const d = (document.querySelector('[name=edec]:checked') || {}).value || 'Approved', r = ($('#evRem') || {}).value || ''; el.textContent = `AssistFlow: Your Student Assistant application result\nFrom: osa@ncf.edu.ph\nTo: ${ST.evalCur.email}\n\nDear ${nm(ST.evalCur)},\n\n` + (d === 'Approved' ? 'Your application has been approved. Please pick up your official evaluation letter at the OSA office.' : 'We regret to inform you that your application was not approved.') + (r ? `\n\nRemarks: ${r}` : '') + '\n\nOffice of Student Affairs, Naga College Foundation, Inc.'; };
A.sendEval = async () => { const d = document.querySelector('[name=edec]:checked').value; await api(`/osa/evaluation/${ST.eid}/decide`, 'POST', { decision: d, remarks: $('#evRem').value }); toast('Decision recorded and email sent', 'ok'); ST.eid = null; route(); };

// ----- orientation & placement -----
P.osa.orientation = async () => {
  const o = await api('/osa/orientation'), s = o.seminar || {}, open = o.positions.filter(p => p.slots - p.assigned - p.pending > 0);
  const posOpts = open.map(p => [p.id, `${p.department} – ${p.title} (${p.slots - p.assigned - p.pending} open)`]);
  return head('Orientation & Placement', 'Schedule the mandatory seminar, assign SAs to departments and positions, and assign trainers.') +
    card(`<h2>Schedule mandatory seminar</h2><form data-form="seminar" class="f f2">${fld('Seminar title *', 'title', s.title || 'Student Assistant Orientation Seminar', 'required')}${fld('Venue *', 'venue', s.venue || 'NCF Audio-Visual Room', 'required')}${fld('Date *', 'date', s.date, 'required', 'date')}${fld('Time *', 'time', s.time || '1:00 PM to 4:00 PM', 'required')}<div class="right" style="grid-column:1/-1"><button class="btn o">Save schedule</button><button type="button" class="btn" data-act="notifySeminar">Notify approved SAs</button></div></form>${s.notified ? info('Approved students were notified by email.') : ''}`) +
    card(`<h2>Seminar attendance</h2>${tbl(['Student', 'Course', 'Attendance'], o.people.map(p => [esc(nm(p)), `${esc(p.course)} · ${esc(p.year_level)}`, `<select data-chg="semAtt" data-id="${p.app_id}">${opts(['Present', 'Late', 'Absent'], p.seminar_att, 'Mark')}</select>`]), 'No approved students yet.')}`) +
    card(`<h2>Placement and trainer assignment</h2>${tbl(['Student', 'Department / Position', 'Trainer (experienced SA)', 'Status', ''], o.people.map(p => p.pstatus === 'Placed' ? [esc(nm(p)), `${esc(p.pdept)} – ${esc(p.ptitle)}`, esc(p.trainer), pill('Placed', 'green'), ''] : [esc(nm(p)), `<select id="pos${p.app_id}">${opts(posOpts, p.position_id, 'Select position')}</select>`, `<input id="tr${p.app_id}" value="${esc(p.trainer || '')}" placeholder="Trainer name">`, pill(p.pstatus || 'Unassigned', 'gray'), `<button class="btn o sm" data-act="assign" data-id="${p.app_id}">Assign</button>`]), 'No approved students awaiting placement.')}
    <h3 style="margin:16px 0 6px">Positions</h3>${tbl(['Department / Office', 'Position', 'Approved slots', 'Assigned', 'Status'], o.positions.map(p => [esc(p.department), esc(p.title), p.slots, p.assigned, p.assigned >= p.slots ? pill('Filled', 'green') : pill('Open', 'amber')]), 'Approve a department requisition to create positions.')}${info('A position is marked Filled once all approved slots are assigned.')}<div class="right"><button class="btn" data-act="confirmPlacements">Confirm placement</button></div>`);
};
F.seminar = async v => { await api('/osa/seminar', 'POST', v); toast('Seminar saved', 'ok'); route(); };
A.notifySeminar = async () => { const f = document.querySelector('[data-form=seminar]'); await api('/osa/seminar', 'POST', Object.fromEntries(new FormData(f))); const r = await api('/osa/seminar/notify', 'POST'); toast(`Notified ${r.count} approved student(s)`, 'ok'); route(); };
C.semAtt = async t => { if (t.value) await api('/osa/seminar/attendance', 'POST', { app_id: +t.dataset.id, status: t.value }); };
A.assign = async t => { const id = t.dataset.id; await api('/osa/placements', 'POST', { app_id: +id, position_id: +$('#pos' + id).value, trainer: $('#tr' + id).value }); toast('Assigned (pending confirmation)', 'ok'); route(); };
A.confirmPlacements = async () => { const r = await api('/osa/placements/confirm', 'POST'); toast(`${r.count} placement(s) confirmed; emails sent`, 'ok'); route(); };

// ----- attendance -----
P.osa.attendance = async () => {
  const a = await api('/osa/attendance'); CACHE.att = a; const depts = [...new Set(a.items.map(x => x.department))];
  const rows = a.items.filter(x => (!ST.adept || x.department === ST.adept) && (!ST.adate || x.date === ST.adate));
  return head('Attendance (New SAs)', 'OSA monitors daily Time-In / Time-Out and sends it to the assigned departments.', '<div class="row"><button class="btn o" data-act="addAtt">Add record</button><button class="btn" data-act="sendAtt">Send to Departments</button></div>') + info('Old SAs: attendance is handled by HR through the biometric system.') +
    card(`<div class="grid g2" style="margin-bottom:12px"><div><label>Department</label><select data-chg="attF" data-f="adept">${opts(depts, ST.adept, 'All departments')}</select></div><div><label>Date</label><input type="date" data-chg="attF" data-f="adate" value="${esc(ST.adate || '')}"></div></div>${tbl(['Student', 'Department', 'Date', 'Time-In', 'Time-Out', 'Status', 'Sent to dept.'], rows.map(x => [esc(nm(x)), esc(x.department), dt(x.date), esc(x.time_in), esc(x.time_out || 'No Time-Out'), pill(x.status, x.status === 'Complete' ? 'green' : 'amber'), x.sent ? pill('Sent', 'green') : pill('Pending', 'gray')]), 'No attendance records.')}`);
};
C.attF = t => { ST[t.dataset.f] = t.value; route(); };
A.addAtt = () => { const p = CACHE.att.placed; if (!p.length) throw new Error('No placed student assistants yet. Confirm a placement first.'); modal(`<h2>Add attendance record</h2><form data-form="addAtt" class="f"><div><label>Student *</label><select name="app_id" required>${opts(p.map(x => [x.app_id, `${nm(x)} – ${x.department}`]), '', 'Select')}</select></div>${fld('Date *', 'date', new Date().toISOString().slice(0, 10), 'required', 'date')}<div class="f f2">${fld('Time-In *', 'time_in', '08:00', 'required', 'time')}${fld('Time-Out', 'time_out', '17:00', '', 'time')}</div><small>Late = Time-In after 8:15 AM. Leave Time-Out empty for “No Time-Out”.</small><div class="right"><button type="button" class="btn o" data-act="closeModal">Cancel</button><button class="btn">Save</button></div></form>`); };
F.addAtt = async v => { await api('/osa/attendance', 'POST', v); closeModal(); toast('Record added', 'ok'); route(); };
A.sendAtt = async () => { const r = await api('/osa/attendance/send', 'POST'); toast(`Sent to ${r.departments} department(s)`, 'ok'); route(); };

// ----- reports -----
P.osa.reports = async () => {
  const t = ST.rtab || 'summary';
  const top = head('Reports', 'Summary of applications, requisitions and placements.', t === 'summary' ? '<button class="btn" data-act="exportRep">Export</button>' : '') + tabs([['summary', 'Summary'], ['retention', 'Data Retention'], ['emails', 'Email Logs']], t, 'rtab');
  if (t === 'summary') {
    const r = await api('/osa/reports'); CACHE.rep = r; const max = Math.max(1, ...r.byStatus.map(x => x[1]));
    const depts = r.requested.map(q => { const d = r.byDept.find(x => x.department === q.department) || {}; return [esc(q.department), q.requested, d.approved || 0, d.filled || 0]; });
    return top + `<div class="grid g2">${card(`<h2>Applications by status</h2>${r.byStatus.map(([l, n]) => `<div class="row" style="margin:6px 0"><span style="width:110px">${l}</span><div class="bar" style="width:${Math.max(2, n / max * 55)}%;${l === 'Rejected' ? 'background:#b42318' : ''}"></div><b>${n}</b></div>`).join('')}`)}${card(`<h2>Requisitions by department</h2>${tbl(['Department', 'Requested', 'Approved', 'Filled'], depts, 'No requisitions yet.')}`)}</div>` +
      card(`<h2>Placement summary</h2><div class="grid g4">${stat('Approved applicants', r.placement.approved)}${stat('Seminar attendees', r.placement.attendees)}${stat('Placed', r.placement.placed)}${stat('Open positions', r.placement.open)}</div>`);
  }
  if (t === 'retention') { const { items } = await api('/osa/retention'); return top + info('OSA reviews and confirms each record before it is deleted or anonymized.') + card(tbl(['Student', 'Application No.', 'Final decision', 'Failed at', 'Decision date', 'Proposed deletion / anonymization', ''], items.map(x => [esc(nm(x)), esc(x.app_no), pill(x.decision || 'Rejected', 'red'), esc(x.fail_stage || '—'), dt(x.decision_date), dt(x.retention_date), x.retention_done ? pill('Anonymized', 'gray') : `<button class="btn o sm" data-act="retain" data-id="${x.id}">Confirm</button>`]), 'No unsuccessful applications.')); }
  const e = await api('/osa/emails'); return top + info(e.live ? 'Live email delivery via Resend is ON.' : 'Demo mode: emails are logged and marked Delivered (set RESEND_API_KEY for real delivery).') + card(tbl(['Time', 'Recipient', 'Subject', 'Delivery'], e.items.map(x => [dtm(x.created_at), esc(x.email_to), esc(x.title), emPill(x.email_status)]), 'No emails yet.'));
};
A.retain = async t => { if (!confirm('Anonymize this applicant’s personal data and delete their uploaded files? This cannot be undone.')) return; await api(`/osa/retention/${t.dataset.id}/confirm`, 'POST'); toast('Record anonymized', 'ok'); route(); };
A.exportRep = () => { const r = CACHE.rep; const rows = [['Applications by status'], ...r.byStatus, [], ['Placement summary'], ['Approved applicants', r.placement.approved], ['Seminar attendees', r.placement.attendees], ['Placed', r.placement.placed], ['Open positions', r.placement.open]]; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.map(x => x.join(',')).join('\n')], { type: 'text/csv' })); a.download = 'assistflow-report.csv'; a.click(); };

// ----- accounts -----
P.osa.accounts = async () => {
  const { items } = await api('/osa/accounts');
  return head('Accounts', 'Department, SASP and OSA accounts are created by OSA. Students register themselves.') + card(`<h2>Create account</h2><form data-form="acct" class="f f2"><div><label>Role *</label><select name="role"><option value="department">Department / Office</option><option value="sasp">SASP Committee</option><option value="osa">OSA</option></select></div>${fld('Department / Office name (departments)', 'dept_name', '')}${fld('First name *', 'first_name', '', 'required')}${fld('Last name *', 'last_name', '', 'required')}${fld('Title', 'title', '', 'placeholder="e.g. Head, Registrar’s Office"')}${fld('Email *', 'email', '', 'required', 'email')}${fld('Temporary password * (min 8)', 'password', '', 'required minlength="8"')}<div class="right" style="grid-column:1/-1"><button class="btn">Create account</button></div></form>`) +
    card(`<h2>Staff accounts</h2>${tbl(['Name', 'Email', 'Role', 'Department / Title'], items.map(u => [esc(nm(u)), esc(u.email), pill(u.role, 'blue'), esc(u.dept_name || u.title || '')]))}`);
};
F.acct = async (v, f) => { await api('/osa/accounts', 'POST', v); toast('Account created', 'ok'); route(); };
