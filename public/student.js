'use strict';
// ===== Student portal =====
const NEXT = {
  none: ['Start your application', 'Complete the Application Form and submit it to OSA.'],
  draft: ['Finish your application', 'Complete the 3-step form and submit it to OSA.'],
  submitted: ['Wait for OSA validation', 'After validation, OSA coordinates your examination with the Guidance Testing Center (GTC).'],
  under_review: ['Wait for OSA validation', 'After validation, OSA coordinates your examination with the Guidance Testing Center (GTC).'],
  returned: ['Resubmit your documents', ''],
  for_gtc: ['Prepare for the GTC examination', 'Your exam schedule will appear once OSA assigns your batch.'],
  for_evaluation: ['Wait for OSA evaluation', 'OSA is evaluating your GTC results and documents.'],
  approved: ['Attend the orientation seminar', 'See Orientation & Placement for the schedule. Pick up your evaluation letter at the OSA office.'],
  rejected: ['Application closed', 'Your application was not approved. See your notifications for details.'],
  placed: ['You are placed!', 'See Orientation & Placement for your assignment.'],
};
const DESC = { submitted: 'OSA has received your application.', under_review: 'OSA is validating your documents. You will receive an email once your application is approved or rejected.', returned: 'OSA returned your application. Please fix the missing documents and resubmit.', for_gtc: 'Your documents are verified. Awaiting GTC examination.', for_evaluation: 'GTC results received. OSA is evaluating your application.', approved: 'Congratulations! Your application was approved.', rejected: 'Your application was not approved.', placed: 'You have been placed in a department.' };
const myApp = async () => (await api('/student/application')).app;

P.student.dashboard = async () => {
  const a = await myApp(), s = a ? a.status : 'none', nx = NEXT[s] || NEXT.none;
  const sched = a && a.batch ? `${dt(a.batch.date)} · ${esc(a.batch.venue)}` : 'To be announced by OSA';
  return head(`Welcome, ${esc(ME.first_name)}`, 'Track your Student Assistant application from one place.', '<a href="#/my-application" class="btn o">Go to My Application</a>') +
    `<div class="grid side2" style="margin-bottom:16px">${card(`<h2>Current application status</h2>${a && a.status !== 'draft' ? `<div class="row">${appPill(s)} <span>Application No. <b>${esc(a.app_no)}</b></span></div><p class="mu">${esc(DESC[s] || '')}</p><div class="kv"><div><small>Submitted</small><b>${dt(a.submitted_at)}</b></div><div><small>Exam schedule</small><b>${sched}</b></div></div>` : `<p class="mu">${a ? 'Your application is still a draft.' : 'You have not started an application yet.'}</p><a href="#/apply" class="btn">${a ? 'Continue application' : 'Start application'}</a>`}`, '').replace('class="card "', 'class="card" style="margin:0"')}
    <div class="card lock" style="margin:0;background:var(--gl)"><small>Next step</small><h2 style="color:var(--g)">${nx[0]}</h2><p>${esc(s === 'returned' ? a.osa_remarks : nx[1])}</p></div></div>` +
    card(`<h2>Progress tracker</h2>${stepper(s === 'none' ? 'draft' : s)}`) + card(`<h2>Recent notifications</h2>${notifTable()}`);
};

// ----- Application form -----
const FORM = { step: 1 };
const reqList = () => `<ul style="margin:8px 0 0;padding-left:18px">${META.checklist.map(c => `<li>${esc(c)}</li>`).join('')}</ul>`;
P.student.apply = async () => {
  const a = await myApp();
  if (a && !['draft', 'returned'].includes(a.status)) return head('Application Form', '') + info('You have already submitted your application. Track it in <a href="#/my-application">My Application</a>.');
  const u = ME, st = FORM.step;
  const bar = `<div class="card">${stepper2(st)}</div>`;
  const ret = a && a.status === 'returned' ? info('<b>Returned by OSA:</b> ' + esc(a.osa_remarks), 'warn') : '';
  let body = '';
  if (st === 1) body = card(`<h2>Personal Information</h2>${info('Prefilled from your account. You can edit any detail before continuing.')}<form id="f1" data-form="appStep1" class="f">
    <div class="row" style="align-items:flex-start;gap:20px"><div style="text-align:center"><span class="ava" id="phv" style="width:100px;height:100px;border-radius:10px;font-size:12px">${u.photo ? `<img src="${u.photo}">` : 'Profile photo'}</span><br><label class="btn o sm" style="margin-top:8px;display:inline-block">Upload photo<input type="file" accept="image/*" hidden data-chg="appPhoto"></label></div>
    <div class="f f2" style="flex:1;min-width:280px">${fld('First name *', 'first_name', u.first_name, 'required')}${fld('Last name *', 'last_name', u.last_name, 'required')}${fld('Student ID *', 'student_id', u.student_id, 'required')}
    <div><label>Course / Program *</label><select name="course" required>${opts(META.courses, u.course)}</select></div><div><label>Year level *</label><select name="year_level" required>${opts(YEARS, u.year_level)}</select></div>${fld('Date of birth *', 'dob', u.dob, 'required', 'date')}
    <div><label>Sex *</label><select name="sex" required>${opts(SEX, u.sex, 'Select')}</select></div>${fld('Contact number *', 'contact', u.contact, 'required')}${fld('School email', 'x', u.email, 'readonly')}<div style="grid-column:1/-1">${fld('Address *', 'address', u.address, 'required')}</div></div></div>
    <div class="right"><button type="button" class="btn o" data-act="saveDraft">Save as Draft</button><button class="btn">Next: Required Documents</button></div></form>`);
  if (st === 2) body = card(`<h2>Required Documents</h2>${info('Upload <b>one PDF</b> that contains all of the documents below. OSA will verify each item.')}<div class="grid g2"><div><b>OSA requirements checklist</b>${reqList()}</div>
    <div class="lock"><b>Requirements file (PDF, max 10 MB)</b><p class="mu">${a && a.has_file ? `✅ Uploaded: <b>${esc(a.file_name)}</b> · <a href="/api/files/application/${a.id}" target="_blank">View</a>` : 'No file uploaded yet.'}</p><input type="file" accept="application/pdf,.pdf" data-chg="reqFile"></div></div>
    <div class="right"><button class="btn o" data-act="step" data-n="1">Back</button><button class="btn" data-act="step" data-n="3" ${a && a.has_file ? '' : 'disabled'}>Next: Review and Submit</button></div>`);
  if (st === 3) body = card(`<h2>Review and Submit</h2><div class="kv"><div><small>Full name</small><b>${esc(nm(u))}</b></div><div><small>Student ID</small><b>${esc(u.student_id)}</b></div><div><small>Course / Year</small><b>${esc(u.course)} · ${esc(u.year_level)}</b></div><div><small>Date of birth</small><b>${dt(u.dob)}</b></div><div><small>Sex</small><b>${esc(u.sex)}</b></div><div><small>Contact</small><b>${esc(u.contact)}</b></div><div style="grid-column:1/-1"><small>Address</small><b>${esc(u.address)}</b></div></div>
    <hr style="border:0;border-top:1px solid var(--bd);margin:14px 0"><div class="row" style="justify-content:space-between"><span>Requirements file: <b>${a && a.has_file ? esc(a.file_name) : 'Missing'}</b></span>${a && a.has_file ? pill('Uploaded', 'green') : pill('Missing', 'red')}</div>
    <label class="chk" style="margin-top:14px"><input type="checkbox" id="confirmBox"> I confirm that all information and documents I submitted are true and correct.</label><div class="right"><button class="btn o" data-act="step" data-n="2">Back</button><button class="btn" data-act="submitApp">Submit to OSA</button></div>`);
  return head('Application Form', `Step ${st} of 3 · One application form, submitted to OSA. No position or department to choose.`) + ret + bar + body;
};
const stepper2 = s => `<div class="step">${['Personal Information', 'Required Documents', 'Review and Submit'].map((l, i) => `${i ? '<span class="ln"></span>' : ''}<span class="s ${i + 1 < s ? 'done' : i + 1 === s ? 'cur' : ''}"><span class="n">${i + 1 < s ? '✓' : i + 1}</span>${l}</span>`).join('')}</div>`;
A.step = t => { FORM.step = +t.dataset.n; go('#/apply'); };
C.appPhoto = async t => { ST.appPhoto = await resizeImg(t.files[0]); $('#phv').innerHTML = `<img src="${ST.appPhoto}">`; };
async function saveStep1(v) { delete v.x; if (ST.appPhoto) v.photo = ST.appPhoto; await api('/student/application', 'PUT', v); ME = (await api('/me')).user; ST.appPhoto = null; }
F.appStep1 = async v => { await saveStep1(v); FORM.step = 2; route(); };
A.saveDraft = async () => { const f = $('#f1'); if (!f.reportValidity || true) { const v = Object.fromEntries(new FormData(f)); await saveStep1(v); toast('Draft saved', 'ok'); } };
C.reqFile = async t => { const f = t.files[0]; if (!f) return; if (f.size > 10 * 1048576) throw new Error('File too large (max 10 MB)'); await api('/student/application/file', 'POST', { name: f.name, data: await rd(f) }); toast('File uploaded', 'ok'); route(); };
A.submitApp = async () => { const r = await api('/student/application/submit', 'POST', { confirm: $('#confirmBox').checked }); FORM.step = 1; toast('Application submitted: ' + r.app_no, 'ok'); go('#/my-application'); };

// ----- My application -----
const TL = [['Submitted', 'Application sent to OSA'], ['OSA Review', 'Requirements under validation'], ['GTC Examination', 'Schedule announced by OSA'], ['OSA Evaluation', 'OSA evaluates results and documents'], ['Accept or Reject', 'Result sent to your school email'], ['Orientation', 'For accepted applicants only']];
P.student['my-application'] = async () => {
  const a = await myApp();
  if (!a || a.status === 'draft') return head('My Application', '') + card(`<p class="mu">You have not submitted an application yet.</p><a class="btn" href="#/apply">Go to Application Form</a>`);
  const c = CUR[a.status], my = NOTIF.items.filter(n => /application|documents|GTC|result|Placement|seminar/i.test(n.title));
  return head('My Application', `Application No. ${esc(a.app_no)} · Submitted ${dt(a.submitted_at)}`) + (a.status === 'returned' ? info('<b>Returned by OSA:</b> ' + esc(a.osa_remarks) + ' <a href="#/apply" data-act="step" data-n="2"><b>Fix and resubmit</b></a>', 'warn') : '') +
    `<div class="grid side2"><div>${card(`<h2>Status timeline</h2><div class="tl">${TL.map(([l, d], i) => { const n = i + 1, k = n < c ? 'done' : n === c ? 'cur' : ''; return `<div class="t ${k}"><span class="c">${n < c ? '✓' : ''}</span><div><b>${l}</b><small>${n === 5 && a.decision ? `${a.decision} · ${dt(a.decision_date)}` : d}</small></div></div>`; }).join('')}</div>`)}</div>
    <div>${card(`<h2>Application details</h2><div class="f"><div><small>Application no.</small><br><b>${esc(a.app_no)}</b></div><div><small>Date submitted</small><br><b>${dt(a.submitted_at)}</b></div><div><small>GTC exam schedule</small><br><b>${a.batch ? dt(a.batch.date) + ' · ' + esc(a.batch.venue) : 'To be announced by OSA'}</b></div><div><small>GTC result</small><br><b>${a.gtc_result ? esc(a.gtc_result) + ' (' + esc(a.gtc_psych) + ', ' + a.gtc_score + ')' : '—'}</b></div><div><small>Status</small><br>${appPill(a.status)}</div></div>`)}
    <div class="card lock"><b>🔒 Evaluation Letter</b> ${['approved', 'placed'].includes(a.status) ? pill('Unlocked', 'green') : pill('Locked', 'gray')}<p>${['approved', 'placed'].includes(a.status) ? 'Approved! Please pick up your official evaluation letter at the OSA office.' : 'If approved, pick up your official evaluation letter at the OSA office.'}</p></div></div></div>` +
    card(`<h2>Submitted requirements</h2><div class="row" style="justify-content:space-between;margin-bottom:10px"><span>📄 <b>${esc(a.file_name || 'Requirements file')}</b></span><a href="/api/files/application/${a.id}" target="_blank" class="btn o sm">View PDF</a></div>${tbl(['Required in your file', 'Status'], META.checklist.map((c, i) => [esc(c), chkPill(a.checklist[i])]))}`) +
    card(`<h2>Notification history</h2>${notifTable(NOTIF.items)}`);
};

// ----- Orientation -----
P.student.orientation = async () => {
  const o = await api('/student/orientation');
  if (!['approved', 'placed'].includes(o.status)) return head('Orientation & Placement', 'For approved applicants. The seminar is mandatory.') + card(`<div class="lock">🔒 This page unlocks when your application is approved by OSA.</div>`);
  return head('Orientation & Placement', 'The mandatory seminar and your department assignment.') + info('Time-In and Time-Out are monitored by OSA and sent to your assigned department. You do not need to log in physically at OSA.') +
    card(`<h2>📅 Mandatory seminar</h2>${o.seminar ? `<div class="kv"><div><small>Schedule</small><b>${dt(o.seminar.date)} · ${esc(o.seminar.time)}</b></div><div><small>Venue</small><b>${esc(o.seminar.venue)}</b></div><div style="grid-column:1/-1"><small>Topics</small><b>${esc(o.seminar.topics)}</b></div>${o.attendance ? `<div><small>Your attendance</small>${pill(o.attendance, o.attendance === 'Absent' ? 'red' : 'green')}</div>` : ''}</div>` : '<p class="mu">OSA has not scheduled the seminar yet. You will be notified by email.</p>'}`) +
    card(`<div class="row" style="justify-content:space-between"><h2>Your placement</h2>${o.placement ? pill('Placed', 'green') : pill('Pending', 'gray')}</div>${o.placement ? `<div class="kv"><div><small>Assigned department / office</small><b>${esc(o.placement.department)}</b></div><div><small>Position</small><b>${esc(o.placement.title)}</b></div><div><small>Trainer</small><b>${esc(o.placement.trainer)}</b></div><div><small>Placement date</small><b>${dt(o.placement.placed_at)}</b></div></div>` : '<p class="mu">OSA will assign you to a department after the seminar.</p>'}`);
};
