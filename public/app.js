'use strict';
// ===== core =====
const P = { student: {}, department: {}, osa: {}, sasp: {} }, A = {}, F = {}, C = {}, ST = {};
let ME = null, META = null, NOTIF = { items: [], unread: 0 }, AFTER = [];
const after = f => AFTER.push(f);
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(p, method = 'GET', body) {
  const r = await fetch('/api' + p, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Request failed'); e.status = r.status; throw e; }
  return j;
}
function toast(m, t = '') { const d = document.createElement('div'); d.className = 'tst ' + t; d.textContent = m; $('#toast').appendChild(d); setTimeout(() => d.remove(), 3800); }
const guard = async fn => { try { await fn(); } catch (e) { if (e.status === 401 && ME) { ME = null; start(); } toast(e.message, 'err'); } };
const rd = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
function resizeImg(file, max = 220) { return new Promise((ok, no) => { const img = new Image(); img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', .8)); }; img.onerror = no; img.src = URL.createObjectURL(file); }); }
const dt = d => { if (!d) return '—'; const x = new Date(String(d).length === 10 ? d + 'T00:00:00' : d); return isNaN(x) ? d : x.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
const dtm = d => { const x = new Date(d); return x.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
const nm = u => [u.first_name, u.last_name].filter(Boolean).join(' ');
const ini = u => ((u.first_name || '?')[0] + (u.last_name || '')[0]).toUpperCase();
const pill = (l, c) => `<span class="pill ${c}">${esc(l)}</span>`;
const APP = { draft: ['Draft', 'gray'], submitted: ['Submitted', 'gray'], under_review: ['Under OSA Review', 'amber'], returned: ['Returned: Missing Docs', 'red'], for_gtc: ['For GTC Exam', 'amber'], for_evaluation: ['For Evaluation', 'amber'], approved: ['Approved', 'green'], rejected: ['Rejected', 'red'], placed: ['Placed', 'green'] };
const appPill = s => pill(...(APP[s] || [s, 'gray']));
const REQ = { draft: ['Draft', 'gray'], submitted: ['Submitted to SASP', 'gray'], under_sasp: ['Under SASP Review', 'amber'], returned: ['Returned by SASP', 'red'], forwarded: ['Forwarded to OSA', 'amber'], approved: ['Approved', 'green'], rejected: ['Rejected', 'red'] };
const reqPill = s => pill(...(REQ[s] || [s, 'gray']));
const chkPill = s => pill(s || 'Pending', { Verified: 'green', 'Under Review': 'amber', 'Not applicable': 'gray', Pending: 'gray' }[s || 'Pending']);
const emPill = s => pill(s, s === 'Delivered' ? 'green' : s === 'Failed' ? 'red' : 'gray');
const card = (i, c = '') => `<section class="card ${c}">${i}</section>`;
const stat = (l, v) => `<div class="stat"><small>${l}</small><b>${v}</b></div>`;
const info = (t, c = '') => `<div class="info ${c}">${t}</div>`;
const head = (t, sub, right = '') => `<div class="ph"><div><h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${right}</div>`;
const tbl = (h, rows, e = 'Nothing here yet.') => `<div class="tw"><table><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${h.length}" class="empty">${e}</td></tr>`}</tbody></table></div>`;
const tabs = (items, cur, key) => `<div class="tabs">${items.map(([k, l]) => `<a data-act="tab" data-key="${key}" data-k="${k}" class="${k === cur ? 'on' : ''}">${l}</a>`).join('')}</div>`;
const opts = (arr, sel, ph) => (ph ? `<option value="">${ph}</option>` : '') + arr.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(l)}</option>`; }).join('');
const fld = (l, name, v = '', extra = '', type = 'text') => `<div><label>${l}</label><input type="${type}" name="${name}" value="${esc(v)}" ${extra}></div>`;
const YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];
const SEX = ['Female', 'Male'];
const STEPS = ['Submitted', 'OSA Review', 'GTC Examination', 'OSA Evaluation', 'Decision', 'Orientation'];
const CUR = { draft: 0, submitted: 2, under_review: 2, returned: 2, for_gtc: 3, for_evaluation: 4, approved: 6, rejected: 5, placed: 7 };
function stepper(s) { const c = CUR[s] ?? 0; return `<div class="step">${STEPS.map((l, i) => { const n = i + 1, k = n < c ? 'done' : n === c ? 'cur' : ''; return `${i ? '<span class="ln"></span>' : ''}<span class="s ${k}"><span class="n">${n < c ? '✓' : n}</span>${l}</span>`; }).join('')}</div>`; }
const NAV = {
  student: [['dashboard', 'Dashboard'], ['apply', 'Apply'], ['my-application', 'My Application'], ['orientation', 'Orientation & Placement'], ['profile', 'My Profile']],
  department: [['dashboard', 'Dashboard'], ['create', 'Create Requisition'], ['requisitions', 'My Requisitions'], ['assigned', 'Assigned SAs'], ['attendance', 'Attendance Records'], ['profile', 'Department Profile']],
  osa: [['dashboard', 'Dashboard'], ['applications', 'Student Applications'], ['requisitions', 'Department Requisitions'], ['gtc', 'GTC Coordination'], ['evaluation', 'Evaluation & Results'], ['orientation', 'Orientation & Placement'], ['attendance', 'Attendance'], ['reports', 'Reports'], ['accounts', 'Accounts']],
  sasp: [['dashboard', 'Dashboard'], ['review', 'Requisition Review'], ['log', 'Decision Log']],
};
const PORTAL = { student: 'Student Portal', department: 'Department Portal', osa: 'OSA Admin Portal', sasp: 'SASP Portal' };
const PARENT = { requisition: 'requisitions' };
const go = h => { if (location.hash === h) route(); else location.hash = h; };
const logo = '<span class="logo">NCF</span>';

// ===== shell / routing =====
function shell() {
  $('#app').innerHTML = `<div class="shell"><aside class="side" id="side"><div class="brand">${logo}<div><b>AssistFlow</b><small>${PORTAL[ME.role]}</small></div></div>
  <nav class="nav">${NAV[ME.role].map(([k, l]) => `<a href="#/${k}" data-nav="${k}">${l}</a>`).join('')}</nav>
  <a class="out" data-act="logout">Sign Out</a><div class="me"><span class="ava">${ME.photo ? `<img src="${ME.photo}">` : esc(ini(ME))}</span><div><b>${esc(nm(ME))}</b><small>${esc(ME.title || ME.course || '')}${ME.role === 'student' && ME.year_level ? ' · ' + esc(ME.year_level) : ''}</small></div></div></aside>
  <div class="main"><header class="top"><div class="row"><button class="burger" data-act="burger">☰</button><b id="ttl"></b></div><div class="hr"><button class="bell" data-act="bell" title="Notifications">🔔<span class="dot" id="dot" hidden></span></button><span>${esc(nm(ME))}</span><div class="drop" id="drop" hidden></div></div></header><main id="view"></main></div></div>`;
}
async function loadNotifs() { try { NOTIF = await api('/notifications'); const d = $('#dot'); if (d) d.hidden = !NOTIF.unread; } catch { } }
async function route() {
  if (!ME) return authView();
  if (!$('#view')) shell();
  const [, page = 'dashboard', param] = location.hash.split('/');
  const fn = P[ME.role][page] || P[ME.role].dashboard, key = PARENT[page] || (P[ME.role][page] ? page : 'dashboard');
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === key));
  $('#ttl').textContent = (NAV[ME.role].find(n => n[0] === key) || [0, ''])[1];
  $('#side').classList.remove('open'); $('#drop').hidden = true; closePanel();
  AFTER = [];
  const v = $('#view'); v.innerHTML = '<p class="mu">Loading…</p>';
  try { await loadNotifs(); v.innerHTML = await fn(param); AFTER.forEach(f => f()); } catch (e) { if (e.status === 401) { ME = null; return start(); } v.innerHTML = info(esc(e.message), 'err'); }
}
function authView() {
  document.querySelector('#app').innerHTML = location.hash === '#/register' ? regView() : loginView();
}
function loginView() {
  const demo = [['Student', 'student@ncf.edu.ph'], ['Department', 'ccs@ncf.edu.ph'], ['SASP', 'sasp@ncf.edu.ph'], ['OSA', 'osa@ncf.edu.ph']];
  return `<div class="login"><div class="lbrand">${logo}<h1>AssistFlow</h1><hr><p>Student Assistant Application and Placement System</p><p style="font-size:12px;margin-top:20px">Naga College Foundation, Inc.</p></div>
  <div class="lform"><div class="in"><h1>Welcome back</h1><p class="mu">Log in with your NCF school email.</p><form data-form="login" class="f" style="margin-top:14px">${fld('School email *', 'email', '', 'required placeholder="name@ncf.edu.ph" autocomplete="username"', 'email')}${fld('Password *', 'password', '', 'required autocomplete="current-password"', 'password')}<button class="btn">Log In</button></form>
  <p class="mu" style="margin-top:12px">Don’t have an account? <a href="#/register"><b>Create an account</b></a> (students)</p>
  <div class="demo"><small>Demo accounts (password <b>ncf12345</b>) — click to fill:</small><br>${demo.map(([l, e]) => `<button class="btn o sm" data-act="fill" data-e="${e}">${l}</button>`).join('')}</div></div></div></div>`;
}
function regView() {
  return `<div class="reg"><div class="row" style="justify-content:center;margin-bottom:14px">${logo.replace('class="logo"', 'class="logo" style="background:var(--g)"')}<h2 style="color:var(--g)">AssistFlow</h2></div>${card(`<h1>Create your student account</h1><p class="mu">Register once, then fill out your application form. Students do not choose a department or position.</p>
  <form data-form="register" class="f" style="margin-top:14px"><div class="f f2">${fld('First name *', 'first_name', '', 'required')}${fld('Last name *', 'last_name', '', 'required')}${fld('Student ID *', 'student_id', '', 'required placeholder="2023-01482"')}${fld('Contact number *', 'contact', '', 'required placeholder="0917 123 4567"')}
  <div><label>Course / Program *</label><select name="course" required>${opts(META.courses, '', 'Select course')}</select></div><div><label>Year level *</label><select name="year_level" required>${opts(YEARS, '', 'Select year')}</select></div></div>
  ${fld('School email *', 'email', '', 'required placeholder="name@ncf.edu.ph"', 'email')}<div class="f f2">${fld('Password *', 'password', '', 'required minlength="8" placeholder="At least 8 characters"', 'password')}${fld('Confirm password *', 'confirm', '', 'required', 'password')}</div>
  <label class="chk"><input type="checkbox" name="agree"> I agree to the Terms of Use and the Data Privacy Notice of Naga College Foundation, Inc.</label>
  ${info('A verification email will be sent to your school email. Department, SASP and OSA accounts are created by OSA.')}<button class="btn">Create Account</button><p class="mu">Already have an account? <a href="#/login"><b>Log in</b></a></p></form>`)}</div>`;
}
async function start() {
  try { if (!META) META = await api('/meta'); ME = (await api('/me')).user; } catch (e) { toast('Cannot reach server', 'err'); }
  $('#app').innerHTML = ''; route();
}
window.addEventListener('hashchange', () => route());
function openPanel(h) { const p = $('#panel'); p.innerHTML = `<div class="box">${h}</div>`; p.classList.add('on'); }
function closePanel() { const p = $('#panel'); if (p) { p.classList.remove('on'); p.innerHTML = ''; } }
function modal(h) { const m = $('#modal'); m.innerHTML = `<div class="box">${h}</div>`; m.classList.add('on'); }
function closeModal() { const m = $('#modal'); m.classList.remove('on'); m.innerHTML = ''; }
const refresh = () => route();

// ===== global events =====
document.addEventListener('click', e => {
  const p = $('#panel'); if (e.target === p) closePanel(); const m = $('#modal'); if (e.target === m) closeModal();
  const t = e.target.closest('[data-act]'); if (!t) { const d = $('#drop'); if (d && !e.target.closest('.hr')) d.hidden = true; return; }
  const fn = A[t.dataset.act]; if (fn) { e.preventDefault(); guard(() => fn(t, e)); }
});
document.addEventListener('submit', e => { const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault(); const fn = F[f.dataset.form]; const v = Object.fromEntries(new FormData(f)); f.querySelectorAll('input[type=checkbox]').forEach(c => v[c.name] = c.checked); guard(() => fn(v, f)); });
document.addEventListener('change', e => { const t = e.target.closest('[data-chg]'); if (t && C[t.dataset.chg]) guard(() => C[t.dataset.chg](t, e)); });
document.addEventListener('input', e => { const t = e.target.closest('[data-inp]'); if (t && C[t.dataset.inp]) C[t.dataset.inp](t, e); });

A.logout = async () => { await api('/logout', 'POST'); ME = null; location.hash = ''; start(); };
A.burger = () => $('#side').classList.toggle('open');
A.fill = t => { document.querySelector('[name=email]').value = t.dataset.e; document.querySelector('[name=password]').value = 'ncf12345'; };
A.tab = t => { ST[t.dataset.key] = t.dataset.k; route(); };
A.closePanel = closePanel; A.closeModal = closeModal;
A.bell = async () => {
  const d = $('#drop'); if (!d.hidden) { d.hidden = true; return; } await loadNotifs();
  d.innerHTML = `<div class="h"><b>Notifications</b><a data-act="readAll">Mark all as read</a></div><div class="sc">${NOTIF.items.slice(0, 12).map(n => `<div class="i ${n.read ? '' : 'un'}"><b>${esc(n.title)}</b><small>${esc(n.body || '')}</small><small>${dtm(n.created_at)} · Email ${esc(n.email_status)}</small></div>`).join('') || '<div class="empty">No notifications yet.</div>'}</div>`; d.hidden = false;
};
A.readAll = async () => { await api('/notifications/read', 'POST'); await loadNotifs(); $('#drop').hidden = true; };
F.login = async v => { ME = (await api('/login', 'POST', v)).user; location.hash = '#/dashboard'; $('#app').innerHTML = ''; route(); };
F.register = async v => {
  if (v.password !== v.confirm) throw new Error('Passwords do not match.');
  ME = (await api('/register', 'POST', v)).user; location.hash = '#/dashboard'; $('#app').innerHTML = ''; toast('Account created. Verification email sent.', 'ok'); route();
};
const notifTable = (n = NOTIF.items.slice(0, 5)) => tbl(['Notification', 'Received', 'Email delivery'], n.map(x => [esc(x.title), dtm(x.created_at), emPill(x.email_status)]), 'No notifications yet.');
// profile (shared by student / department)
function profileView() {
  const e = ST.editProfile, u = ME, ro = e ? '' : 'readonly disabled';
  const stu = u.role === 'student';
  return head(stu ? 'My Profile' : 'Department Profile', 'Your account and personal details.', e ? '' : '<button class="btn o" data-act="editProfile">Edit profile</button>') + card(`<form data-form="profile" class="f"><div class="row" style="align-items:flex-start;gap:20px"><div style="text-align:center"><span class="ava" style="width:90px;height:90px;font-size:24px;border-radius:12px">${u.photo ? `<img src="${u.photo}">` : esc(ini(u))}</span>${e ? '<br><label class="btn o sm" style="margin-top:8px;display:inline-block">Upload photo<input type="file" accept="image/*" hidden data-chg="profPhoto"></label>' : ''}</div>
  <div class="f f2" style="flex:1;min-width:260px">${fld('First name', 'first_name', u.first_name, ro)}${fld('Last name', 'last_name', u.last_name, ro)}
  ${stu ? `${fld('Student ID', 'x', u.student_id, 'readonly disabled')}<div><label>Course / Program</label><select name="course" ${ro}>${opts(META.courses, u.course)}</select></div><div><label>Year level</label><select name="year_level" ${ro}>${opts(YEARS, u.year_level)}</select></div>${fld('Contact number', 'contact', u.contact, ro)}${fld('Date of birth', 'dob', u.dob, ro, 'date')}<div><label>Sex</label><select name="sex" ${ro}>${opts(SEX, u.sex, '—')}</select></div><div style="grid-column:1/-1">${fld('Address', 'address', u.address, ro)}</div>`
    : `${fld('Department / Office', 'dept_name', u.dept_name, ro)}${fld('Position / Title', 'title', u.title, ro)}${fld('Contact number', 'contact', u.contact, ro)}`}${fld('School email', 'x2', u.email, 'readonly disabled')}</div></div>${e ? '<div class="right"><button type="button" class="btn o" data-act="cancelEdit">Cancel</button><button class="btn">Save changes</button></div>' : ''}</form>`);
}
A.editProfile = () => { ST.editProfile = true; route(); }; A.cancelEdit = () => { ST.editProfile = false; ST.photo = null; route(); };
C.profPhoto = async t => { ST.photo = await resizeImg(t.files[0]); t.closest('form').querySelector('.ava').innerHTML = `<img src="${ST.photo}">`; };
F.profile = async v => { delete v.x; delete v.x2; if (ST.photo) v.photo = ST.photo; ME = (await api('/me', 'PUT', v)).user; ST.editProfile = false; ST.photo = null; $('#view') && (document.querySelector('#app').innerHTML = ''); toast('Profile updated', 'ok'); route(); };
P.student.profile = P.department.profile = async () => profileView();
