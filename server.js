'use strict';
// AssistFlow backend: zero-dependency Node.js (>=22.13) + built-in SQLite. Serves API + static frontend.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(path.join(DATA, 'uploads'), { recursive: true });
const db = new DatabaseSync(path.join(DATA, 'assistflow.db'));
db.exec('PRAGMA journal_mode=WAL;');
const nz = a => a.map(v => (v === undefined ? null : v));
const all = (s, ...p) => db.prepare(s).all(...nz(p));
const get = (s, ...p) => db.prepare(s).get(...nz(p));
const run = (s, ...p) => db.prepare(s).run(...nz(p));
const insert = (s, ...p) => Number(run(s, ...p).lastInsertRowid);

db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE, pass TEXT, role TEXT, first_name TEXT, last_name TEXT, student_id TEXT, contact TEXT, course TEXT, year_level TEXT, dob TEXT, sex TEXT, address TEXT, photo TEXT, dept_name TEXT, title TEXT, active INTEGER DEFAULT 1, created_at TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS applications(id INTEGER PRIMARY KEY, user_id INTEGER UNIQUE, app_no TEXT, status TEXT, file_name TEXT, file_path TEXT, checklist TEXT, osa_remarks TEXT, batch_id INTEGER, gtc_psych TEXT, gtc_score INTEGER, gtc_result TEXT, gtc_received TEXT, eval_checks TEXT, decision TEXT, decision_remarks TEXT, decision_date TEXT, fail_stage TEXT, retention_date TEXT, retention_done INTEGER DEFAULT 0, submitted_at TEXT, created_at TEXT, seminar_att TEXT);
CREATE TABLE IF NOT EXISTS batches(id INTEGER PRIMARY KEY, name TEXT, date TEXT, venue TEXT, status TEXT);
CREATE TABLE IF NOT EXISTS requisitions(id INTEGER PRIMARY KEY, dept_user_id INTEGER, department TEXT, head TEXT, date TEXT, date_needed TEXT, personnel INTEGER, position_title TEXT, reason TEXT, specs TEXT, skills TEXT, head_sig TEXT, div_head TEXT, div_sig TEXT, file_name TEXT, file_path TEXT, status TEXT, sasp_sigs TEXT, return_reason TEXT, decision TEXT, decision_remarks TEXT, decision_date TEXT, created_at TEXT, submitted_at TEXT);
CREATE TABLE IF NOT EXISTS positions(id INTEGER PRIMARY KEY, req_id INTEGER, dept_user_id INTEGER, department TEXT, title TEXT, slots INTEGER, assigned INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS placements(id INTEGER PRIMARY KEY, app_id INTEGER UNIQUE, position_id INTEGER, trainer TEXT, status TEXT, placed_at TEXT);
CREATE TABLE IF NOT EXISTS seminar(id INTEGER PRIMARY KEY, title TEXT, venue TEXT, date TEXT, time TEXT, topics TEXT, notified INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sasp_log(id INTEGER PRIMARY KEY, req_id INTEGER, department TEXT, decision TEXT, remarks TEXT, date TEXT);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY, user_id INTEGER, title TEXT, body TEXT, email_to TEXT, email_status TEXT, created_at TEXT, read INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS attendance(id INTEGER PRIMARY KEY, app_id INTEGER, department TEXT, date TEXT, time_in TEXT, time_out TEXT, status TEXT, sent INTEGER DEFAULT 0);
`);

// ---------- constants ----------
const CHECKLIST = ['Application Letter addressed to SASP Committee', 'For freshman: SHS/ALS Learner\u2019s Progress Report Card or DepEd SF9', 'For transferee / current undergrad: Certificate of Grades (last semester attended)', 'Certificate of Good Moral Character', 'Income Tax Return (ITR) / Indigent Certificate (DSWD / Barangay LGU)', 'PNP Clearance', 'Health Certificate', 'Latest ID pictures, white background: two (2) 1\u00d71 and one (1) 2\u00d72', 'Sketch of residence'];
const EVAL_ITEMS = ['Personal Data Form', 'Resume / CV', 'Class Schedule (free hours match duty schedule)', 'Grades copy', 'Police Clearance'];
const SIGNERS = [['coordinator', 'Scholarship Coordinator (Member)'], ['sao', 'SAO Adviser (Member)'], ['hrmo', 'HRMO Director (Member)'], ['head_osa', 'Head, OSA (Member)'], ['chair', 'VP for Administrative & Institutional Affairs (Chairperson)']];
const COURSES = ['BS Information Technology', 'BS Computer Science', 'BS Accountancy', 'BS Business Administration', 'BS Nursing', 'BS Education', 'BS Elementary Education', 'BS Criminology', 'BS Hospitality Management'];

// ---------- helpers ----------
class E extends Error { constructor(s, m) { super(m); this.s = s; } }
const now = () => new Date().toISOString();
const today = () => now().slice(0, 10);
const J = s => { try { return JSON.parse(s || '{}'); } catch { return {}; } };
const plusYear = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return d.toISOString().slice(0, 10); };
const need = (b, ...k) => { for (const x of k) if (b[x] === undefined || b[x] === null || String(b[x]).trim() === '') throw new E(400, 'Missing field: ' + x.replace(/_/g, ' ')); };
const strip = o => { if (!o) return o; const c = { ...o }; delete c.file_path; delete c.pass; return c; };
function hash(pw) { const s = crypto.randomBytes(16).toString('hex'); return s + ':' + crypto.scryptSync(pw, s, 32).toString('hex'); }
function verify(pw, h) { if (!h) return false; const [s, k] = h.split(':'); return crypto.timingSafeEqual(Buffer.from(k, 'hex'), crypto.scryptSync(pw, s, 32)); }

async function sendEmail(to, subject, text) {
  if (!process.env.RESEND_API_KEY) return 'Delivered'; // demo mode: simulated delivery, logged in DB
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: process.env.MAIL_FROM || 'AssistFlow <onboarding@resend.dev>', to: [to], subject, text }) });
    return r.ok ? 'Delivered' : 'Failed';
  } catch { return 'Failed'; }
}
function notify(userId, title, body) {
  const u = get('select email from users where id=?', userId); if (!u) return;
  const id = insert('insert into notifications(user_id,title,body,email_to,email_status,created_at) values(?,?,?,?,?,?)', userId, title, body, u.email, 'Pending', now());
  sendEmail(u.email, title, body).then(st => run('update notifications set email_status=? where id=?', st, id));
}
const notifyRole = (role, t, b) => all('select id from users where role=? and active=1', role).forEach(u => notify(u.id, t, b));

function saveFile(name, dataUrl, maxMB, exts) {
  const m = /^data:([\w/+.-]+);base64,(.*)$/s.exec(dataUrl || ''); if (!m) throw new E(400, 'Invalid file');
  const buf = Buffer.from(m[2], 'base64'); if (buf.length > maxMB * 1048576) throw new E(400, 'File too large (max ' + maxMB + ' MB)');
  const ext = path.extname(name || '').toLowerCase();
  if (!exts.includes(ext)) throw new E(400, 'Allowed file types: ' + exts.join(', '));
  const fn = crypto.randomBytes(12).toString('hex') + ext;
  fs.writeFileSync(path.join(DATA, 'uploads', fn), buf); return fn;
}
const delFile = fn => { if (fn) try { fs.unlinkSync(path.join(DATA, 'uploads', fn)); } catch {} };
const MIME = { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function sendFile(res, full, name) {
  if (!fs.existsSync(full)) throw new E(404, 'File not found');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Content-Disposition': 'inline; filename="' + (name || 'file').replace(/"/g, '') + '"' });
  fs.createReadStream(full).pipe(res);
}

// ---------- seed ----------
function seed() {
  if (get('select count(*) c from users').c) return;
  const pw = hash('ncf12345'), t = now();
  const u = (email, role, f, l, extra = {}) => insert('insert into users(email,pass,role,first_name,last_name,student_id,contact,course,year_level,dob,sex,address,dept_name,title,created_at) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', email, pw, role, f, l, extra.sid, extra.contact, extra.course, extra.year, extra.dob, extra.sex, extra.address, extra.dept, extra.title, t);
  u('osa@ncf.edu.ph', 'osa', 'Carmela T.', 'Ocampo', { title: 'OSA Administrator' });
  u('sasp@ncf.edu.ph', 'sasp', 'Prof. Maria Teresa', 'Alcantara', { title: 'SASP Committee' });
  u('ccs@ncf.edu.ph', 'department', 'Engr. Ricardo', 'Bautista', { dept: 'College of Computer Studies', title: 'Head, College of Computer Studies', contact: '0917 555 0101' });
  u('library@ncf.edu.ph', 'department', 'Ms. Lorna', 'Reyes', { dept: 'Library', title: 'Head Librarian', contact: '0917 555 0102' });
  u('student@ncf.edu.ph', 'student', 'Maria Angelica', 'Dela Cruz', { sid: '2023-01482', contact: '0917 123 4567', course: 'BS Information Technology', year: '3rd Year', dob: '2004-03-14', sex: 'Female', address: 'Brgy. Triangulo, Naga City, Camarines Sur' });
  u('student2@ncf.edu.ph', 'student', 'Carlo Jericho', 'Bueno', { sid: '2022-00931', contact: '0917 222 3344', course: 'BS Education', year: '4th Year', dob: '2003-06-02', sex: 'Male', address: 'Brgy. Concepcion, Naga City' });
}
seed();

// ---------- router ----------
const routes = [];
const R = (m, p, roles, fn) => routes.push({ m, re: new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), roles, fn });
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, v.join('=')]));
const currentUser = req => { const t = cookies(req).sid; return t ? get('select u.* from sessions s join users u on u.id=s.user_id where s.token=? and u.active=1', t) : null; };
const json = (res, s, o, h = {}) => { res.writeHead(s, { 'Content-Type': 'application/json', ...h }); res.end(JSON.stringify(o)); };
const readBody = req => new Promise((ok, no) => { let n = 0; const ch = []; req.on('data', c => { n += c.length; if (n > 15e6) { no(new E(413, 'Request too large')); req.destroy(); } else ch.push(c); }); req.on('end', () => { try { ok(ch.length ? JSON.parse(Buffer.concat(ch).toString()) : {}); } catch { no(new E(400, 'Bad JSON')); } }); });

// ---------- auth ----------
const pubUser = u => { const c = { ...u }; delete c.pass; return c; };
function startSession(req, res, user) {
  const tok = crypto.randomBytes(24).toString('hex');
  run('insert into sessions(token,user_id,created_at) values(?,?,?)', tok, user.id, now());
  const secure = (req.headers['x-forwarded-proto'] || '') === 'https' ? '; Secure' : '';
  return { 'Set-Cookie': `sid=${tok}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800${secure}` };
}
R('GET', '/api/meta', null, () => ({ checklist: CHECKLIST, evalItems: EVAL_ITEMS, signers: SIGNERS, courses: COURSES }));
R('POST', '/api/login', null, ({ req, res, body }) => {
  need(body, 'email', 'password');
  const u = get('select * from users where lower(email)=? and active=1', String(body.email).trim().toLowerCase());
  if (!u || !verify(String(body.password), u.pass)) throw new E(401, 'Incorrect email or password.');
  return { _h: startSession(req, res, u), user: pubUser(u) };
});
R('POST', '/api/register', null, ({ req, res, body }) => {
  need(body, 'first_name', 'last_name', 'student_id', 'contact', 'course', 'year_level', 'email', 'password');
  const email = String(body.email).trim().toLowerCase();
  if (!/^[^\s@]+@ncf\.edu\.ph$/.test(email)) throw new E(400, 'Please use your NCF school email (name@ncf.edu.ph).');
  if (!/^\d{4}-\d{4,6}$/.test(body.student_id)) throw new E(400, 'Student ID format should look like 2023-01482.');
  if (String(body.password).length < 8) throw new E(400, 'Password must be at least 8 characters.');
  if (!body.agree) throw new E(400, 'You must agree to the Terms of Use and Data Privacy Notice.');
  if (get('select 1 from users where lower(email)=? or student_id=?', email, body.student_id)) throw new E(409, 'This student ID or email is already registered.');
  const id = insert('insert into users(email,pass,role,first_name,last_name,student_id,contact,course,year_level,created_at) values(?,?,?,?,?,?,?,?,?,?)', email, hash(String(body.password)), 'student', body.first_name.trim(), body.last_name.trim(), body.student_id, body.contact, body.course, body.year_level, now());
  notify(id, 'Verification email sent to ' + email, 'Welcome to AssistFlow! Your school email has been verified.');
  return { _h: startSession(req, res, get('select * from users where id=?', id)), user: pubUser(get('select * from users where id=?', id)) };
});
R('POST', '/api/logout', null, ({ req, res }) => { const t = cookies(req).sid; if (t) run('delete from sessions where token=?', t); return { _h: { 'Set-Cookie': 'sid=; Path=/; Max-Age=0' }, ok: true }; });
R('GET', '/api/me', null, ({ user }) => ({ user: user ? pubUser(user) : null }));
R('PUT', '/api/me', 'any', ({ user, body }) => {
  const f = ['first_name', 'last_name', 'contact', 'course', 'year_level', 'dob', 'sex', 'address', 'photo', 'title', 'dept_name'].filter(k => body[k] !== undefined);
  if (body.photo && body.photo.length > 400000) throw new E(400, 'Photo too large');
  if (f.length) run(`update users set ${f.map(k => k + '=?').join(',')} where id=?`, ...f.map(k => body[k]), user.id);
  return { user: pubUser(get('select * from users where id=?', user.id)) };
});
R('GET', '/api/notifications', 'any', ({ user }) => ({ items: all('select id,title,body,email_status,created_at,read from notifications where user_id=? order by id desc limit 50', user.id), unread: get('select count(*) c from notifications where user_id=? and read=0', user.id).c }));
R('POST', '/api/notifications/read', 'any', ({ user }) => { run('update notifications set read=1 where user_id=?', user.id); return { ok: true }; });

// ---------- student ----------
const APPQ = 'select a.*,u.first_name,u.last_name,u.course,u.year_level,u.email,u.student_id,u.contact,u.dob,u.sex,u.address from applications a join users u on u.id=a.user_id';
const outApp = a => { if (!a) return null; const c = strip(a); c.checklist = J(a.checklist); c.eval_checks = J(a.eval_checks); c.has_file = !!a.file_path; c.batch = a.batch_id ? get('select * from batches where id=?', a.batch_id) : null; return c; };
const editable = a => !a || ['draft', 'returned'].includes(a.status);
R('GET', '/api/student/application', ['student'], ({ user }) => ({ app: outApp(get(APPQ + ' where a.user_id=?', user.id)) }));
R('PUT', '/api/student/application', ['student'], ({ user, body }) => {
  let a = get('select * from applications where user_id=?', user.id);
  if (!editable(a)) throw new E(400, 'Application already submitted.');
  const f = ['first_name', 'last_name', 'student_id', 'course', 'year_level', 'contact', 'dob', 'sex', 'address', 'photo'].filter(k => body[k] !== undefined);
  if (body.photo && body.photo.length > 400000) throw new E(400, 'Photo too large');
  if (f.length) run(`update users set ${f.map(k => k + '=?').join(',')} where id=?`, ...f.map(k => body[k]), user.id);
  if (!a) insert('insert into applications(user_id,status,checklist,eval_checks,created_at) values(?,?,?,?,?)', user.id, 'draft', '{}', '{}', now());
  return { ok: true };
});
R('POST', '/api/student/application/file', ['student'], ({ user, body }) => {
  const a = get('select * from applications where user_id=?', user.id);
  if (!a || !editable(a)) throw new E(400, 'Save your personal information first.');
  const fn = saveFile(body.name, body.data, 10, ['.pdf']);
  delFile(a.file_path);
  run('update applications set file_name=?,file_path=? where id=?', body.name, fn, a.id);
  return { ok: true };
});
R('POST', '/api/student/application/submit', ['student'], ({ user, body }) => {
  const a = get('select * from applications where user_id=?', user.id);
  if (!a || !editable(a)) throw new E(400, 'Nothing to submit.');
  const u = get('select * from users where id=?', user.id);
  for (const k of ['first_name', 'last_name', 'student_id', 'course', 'year_level', 'contact', 'dob', 'sex', 'address']) if (!u[k]) throw new E(400, 'Please complete your personal information (' + k.replace(/_/g, ' ') + ').');
  if (!a.file_path) throw new E(400, 'Please upload your requirements file (PDF).');
  if (!body.confirm) throw new E(400, 'Please confirm that your information is true and correct.');
  const old = J(a.checklist), cl = {};
  CHECKLIST.forEach((_, i) => { cl[i] = old[i] === 'Verified' || old[i] === 'Not applicable' ? old[i] : 'Under Review'; });
  const appNo = a.app_no || `SA-${new Date().getFullYear()}-${String(a.id).padStart(4, '0')}`;
  run('update applications set status=?,app_no=?,checklist=?,submitted_at=?,osa_remarks=null where id=?', 'submitted', appNo, JSON.stringify(cl), now(), a.id);
  notify(user.id, `Application received by OSA (${appNo})`, 'Your Student Assistant application has been received. OSA will validate your documents.');
  notifyRole('osa', `New application ${appNo} submitted`, `${u.first_name} ${u.last_name} (${u.course}) submitted an application.`);
  return { ok: true, app_no: appNo };
});
R('GET', '/api/student/orientation', ['student'], ({ user }) => {
  const a = get('select * from applications where user_id=?', user.id); if (!a) return { status: null };
  const seminar = get('select * from seminar where notified=1 order by id desc limit 1');
  const placement = get('select pl.*,p.title,p.department from placements pl join positions p on p.id=pl.position_id where pl.app_id=? and pl.status=?', a.id, 'Placed');
  return { status: a.status, seminar, placement, attendance: a.seminar_att };
});
R('GET', '/api/files/application/:id', ['student', 'osa'], ({ user, params, res }) => {
  const a = get('select * from applications where id=?', params.id);
  if (!a || !a.file_path || (user.role === 'student' && a.user_id !== user.id)) throw new E(404, 'File not found');
  sendFile(res, path.join(DATA, 'uploads', a.file_path), a.file_name); return undefined;
});

// ---------- requisitions (department / sasp / osa) ----------
const REQL = 'select id,dept_user_id,department,head,date,date_needed,personnel,position_title,status,sasp_sigs,created_at,submitted_at,return_reason,decision,decision_remarks,decision_date from requisitions';
const outReq = (r, full) => { const c = { ...r }; c.sigs = J(r.sasp_sigs); c.signed = SIGNERS.filter(([k]) => c.sigs[k]).length; delete c.sasp_sigs; if (full) c.has_file = !!r.file_path; delete c.file_path; return c; };
const reqVisible = (u, r) => u.role === 'department' ? r.dept_user_id === u.id : u.role === 'sasp' ? r.status !== 'draft' : ['forwarded', 'approved', 'rejected'].includes(r.status);
R('GET', '/api/requisitions', ['department', 'sasp', 'osa'], ({ user }) => {
  const rows = user.role === 'department' ? all(REQL + ' where dept_user_id=? order by id desc', user.id) : user.role === 'sasp' ? all(REQL + " where status!='draft' order by id desc") : all(REQL + " where status in ('forwarded','approved','rejected') order by id desc");
  return { items: rows.map(r => outReq(r)) };
});
R('GET', '/api/requisitions/:id', ['department', 'sasp', 'osa'], ({ user, params }) => {
  const r = get('select * from requisitions where id=?', params.id);
  if (!r || !reqVisible(user, r)) throw new E(404, 'Requisition not found');
  return { req: outReq(r, true) };
});
R('GET', '/api/files/requisition/:id', ['department', 'sasp', 'osa'], ({ user, params, res }) => {
  const r = get('select * from requisitions where id=?', params.id);
  if (!r || !r.file_path || !reqVisible(user, r)) throw new E(404, 'File not found');
  sendFile(res, path.join(DATA, 'uploads', r.file_path), r.file_name); return undefined;
});
R('POST', '/api/requisitions', ['department'], ({ user, body }) => {
  let r = body.id ? get('select * from requisitions where id=? and dept_user_id=?', body.id, user.id) : null;
  if (body.id && !r) throw new E(404, 'Requisition not found');
  if (r && !['draft', 'returned'].includes(r.status)) throw new E(400, 'This requisition can no longer be edited.');
  for (const k of ['head_sig', 'div_sig']) if (body[k] && body[k].length > 700000) throw new E(400, 'Signature image too large');
  const id = r ? r.id : insert('insert into requisitions(dept_user_id,date,status,sasp_sigs,created_at) values(?,?,?,?,?)', user.id, today(), 'draft', '{}', now());
  const f = ['department', 'head', 'date_needed', 'personnel', 'position_title', 'reason', 'specs', 'skills', 'head_sig', 'div_head', 'div_sig'].filter(k => body[k] !== undefined);
  run(`update requisitions set ${f.map(k => k + '=?').join(',')} where id=?`, ...f.map(k => body[k]), id);
  if (body.action === 'submit') {
    const x = get('select * from requisitions where id=?', id);
    for (const k of ['department', 'head', 'date_needed', 'position_title', 'reason']) if (!x[k]) throw new E(400, 'Please fill in: ' + k.replace(/_/g, ' '));
    if (!(Number(x.personnel) > 0)) throw new E(400, 'No. of personnel needed must be at least 1.');
    if (!x.file_path && !(x.head_sig && x.div_sig)) throw new E(400, 'Head and Division Head signatures are required (e-sign, upload, or attach a scanned signed form).');
    run('update requisitions set status=?,submitted_at=?,return_reason=null where id=?', 'submitted', now(), id);
    notifyRole('sasp', 'New requisition from ' + x.department, `${x.department} requests ${x.personnel} student assistant(s) for ${x.position_title}.`);
    notify(user.id, 'Requisition submitted to SASP', `Your requisition for ${x.position_title} was submitted.`);
  }
  return { id, status: get('select status from requisitions where id=?', id).status };
});
R('POST', '/api/requisitions/:id/file', ['department'], ({ user, params, body }) => {
  const r = get('select * from requisitions where id=? and dept_user_id=?', params.id, user.id);
  if (!r || !['draft', 'returned'].includes(r.status)) throw new E(400, 'Cannot attach file.');
  const fn = saveFile(body.name, body.data, 10, ['.pdf', '.jpg', '.jpeg', '.png']); delFile(r.file_path);
  run('update requisitions set file_name=?,file_path=? where id=?', body.name, fn, r.id); return { ok: true };
});
R('GET', '/api/dept/summary', ['department'], ({ user }) => {
  const c = s => get(`select count(*) c from requisitions where dept_user_id=? and status in (${s})`, user.id).c;
  const p = get('select coalesce(sum(slots),0) s,coalesce(sum(assigned),0) a from positions where dept_user_id=?', user.id);
  return { draft: c("'draft','returned'"), pending: c("'submitted','under_sasp','forwarded'"), approved: c("'approved'"), rejected: c("'rejected'"), slots: p.s, filled: p.a, recent: all(REQL + ' where dept_user_id=? order by id desc limit 5', user.id).map(r => outReq(r)) };
});
R('GET', '/api/dept/assigned', ['department'], ({ user }) => ({ items: all("select u.first_name,u.last_name,u.course,u.year_level,u.email,p.title,pl.trainer,pl.placed_at from placements pl join applications a on a.id=pl.app_id join users u on u.id=a.user_id join positions p on p.id=pl.position_id where pl.status='Placed' and p.dept_user_id=? order by pl.id desc", user.id) }));
R('GET', '/api/dept/attendance', ['department'], ({ user }) => ({ items: all("select u.first_name,u.last_name,t.date,t.time_in,t.time_out,t.status from attendance t join applications a on a.id=t.app_id join users u on u.id=a.user_id join placements pl on pl.app_id=a.id join positions p on p.id=pl.position_id where t.sent=1 and p.dept_user_id=? order by t.date desc,t.id desc", user.id) }));

// SASP
R('POST', '/api/requisitions/:id/open', ['sasp'], ({ params }) => { run("update requisitions set status='under_sasp' where id=? and status='submitted'", params.id); return { ok: true }; });
const sraq = (id) => { const r = get('select * from requisitions where id=?', id); if (!r || !['submitted', 'under_sasp'].includes(r.status)) throw new E(400, 'This requisition is not awaiting SASP review.'); return r; };
R('POST', '/api/requisitions/:id/sign', ['sasp'], ({ params, body }) => {
  const r = sraq(params.id); if (!SIGNERS.some(s => s[0] === body.key)) throw new E(400, 'Unknown signer');
  const sg = J(r.sasp_sigs); sg[body.key] = body.value ? now() : undefined;
  run('update requisitions set sasp_sigs=? where id=?', JSON.stringify(sg), r.id); return { ok: true };
});
R('POST', '/api/requisitions/:id/forward', ['sasp'], ({ params }) => {
  const r = sraq(params.id), sg = J(r.sasp_sigs);
  if (SIGNERS.some(([k]) => !sg[k])) throw new E(400, 'All 5 signatures must be complete before forwarding. Use Return to Department if one is missing.');
  run("update requisitions set status='forwarded' where id=?", r.id);
  insert('insert into sasp_log(req_id,department,decision,remarks,date) values(?,?,?,?,?)', r.id, r.department, 'Forwarded to OSA', 'All five signatures complete.', now());
  notifyRole('osa', 'SASP forwarded a requisition from ' + r.department, `${r.position_title} - ${r.personnel} personnel needed.`);
  notify(r.dept_user_id, 'Requisition forwarded to OSA', 'SASP reviewed and forwarded your requisition to OSA for validation and decision.');
  return { ok: true };
});
R('POST', '/api/requisitions/:id/return', ['sasp'], ({ params, body }) => {
  const r = sraq(params.id); need(body, 'reason');
  run("update requisitions set status='returned',return_reason=? where id=?", body.reason, r.id);
  insert('insert into sasp_log(req_id,department,decision,remarks,date) values(?,?,?,?,?)', r.id, r.department, 'Returned', 'Returned: ' + body.reason, now());
  notify(r.dept_user_id, 'Requisition returned by SASP', body.reason); return { ok: true };
});
R('GET', '/api/sasp/summary', ['sasp'], () => {
  const c = s => get(`select count(*) c from requisitions where status in (${s})`).c;
  const miss = all("select sasp_sigs from requisitions where status in ('submitted','under_sasp')").filter(r => !J(r.sasp_sigs).chair).length;
  return { needs: c("'submitted','under_sasp'"), forwarded: c("'forwarded','approved','rejected'"), returned: c("'returned'"), missingChair: miss };
});
R('GET', '/api/sasp/log', ['sasp'], () => ({ items: all('select * from sasp_log order by id desc') }));

// OSA - requisition decision
R('POST', '/api/requisitions/:id/decide', ['osa'], ({ params, body }) => {
  const r = get('select * from requisitions where id=?', params.id);
  if (!r || r.status !== 'forwarded') throw new E(400, 'This requisition is not awaiting an OSA decision.');
  let d = body.decision, rem = body.remarks || '';
  if (!['approved', 'rejected'].includes(d)) throw new E(400, 'Choose Approve or Reject.');
  if (!J(r.sasp_sigs).chair) { d = 'rejected'; rem = 'Chairperson signature is missing. ' + rem; }
  run('update requisitions set status=?,decision=?,decision_remarks=?,decision_date=? where id=?', d, d, rem, today(), r.id);
  if (d === 'approved') insert('insert into positions(req_id,dept_user_id,department,title,slots) values(?,?,?,?,?)', r.id, r.dept_user_id, r.department, r.position_title, r.personnel);
  notify(r.dept_user_id, 'Requisition ' + d, d === 'approved' ? `Your requisition for ${r.position_title} (${r.personnel} slot/s) was approved. Approved slots are now open for placement.` : 'Your requisition was rejected. ' + rem);
  return { ok: true, decision: d };
});

// ---------- OSA: applications ----------
const APPL = APPQ + " where a.status!='draft'";
R('GET', '/api/osa/summary', ['osa'], () => {
  const c = s => get(`select count(*) c from applications where status in (${s})`).c;
  return {
    new: c("'submitted'"), review: c("'under_review'"), gtc: c("'for_gtc'"), eval: c("'for_evaluation'"), pendingReq: get("select count(*) c from requisitions where status='forwarded'").c, placed: c("'placed'"),
    missingDocs: get("select count(*) c from applications where status='returned'").c, missingChair: all("select sasp_sigs from requisitions where status='forwarded'").filter(r => !J(r.sasp_sigs).chair).length, gtcWaiting: get("select count(*) c from batches where status='Scheduled'").c,
    recent: all("select title,created_at from notifications where user_id in (select id from users where role='osa') order by id desc limit 6")
  };
});
R('GET', '/api/osa/applications', ['osa'], () => ({ items: all(APPL + ' order by a.id desc').map(outApp) }));
R('GET', '/api/osa/applications/:id', ['osa'], ({ params }) => { const a = get(APPQ + ' where a.id=?', params.id); if (!a) throw new E(404, 'Not found'); return { app: outApp(a) }; });
const appById = id => { const a = get('select * from applications where id=?', id); if (!a) throw new E(404, 'Application not found'); return a; };
R('POST', '/api/osa/applications/:id/start', ['osa'], ({ params }) => { run("update applications set status='under_review' where id=? and status='submitted'", params.id); return { ok: true }; });
R('POST', '/api/osa/applications/:id/checklist', ['osa'], ({ params, body }) => {
  const a = appById(params.id); if (!['submitted', 'under_review'].includes(a.status)) throw new E(400, 'Application is no longer under document review.');
  if (!['Pending', 'Under Review', 'Verified', 'Not applicable'].includes(body.status) || !(body.index >= 0 && body.index < CHECKLIST.length)) throw new E(400, 'Invalid value');
  const cl = J(a.checklist); cl[body.index] = body.status; run('update applications set checklist=? where id=?', JSON.stringify(cl), a.id); return { ok: true };
});
R('POST', '/api/osa/applications/:id/send-gtc', ['osa'], ({ params, body }) => {
  const a = appById(params.id); if (!['submitted', 'under_review'].includes(a.status)) throw new E(400, 'Application is not under review.');
  const cl = J(a.checklist); if (CHECKLIST.some((_, i) => !['Verified', 'Not applicable'].includes(cl[i]))) throw new E(400, 'Verify every document (or mark Not applicable) before sending to GTC.');
  run("update applications set status='for_gtc',osa_remarks=? where id=?", body.remarks || null, a.id);
  notify(a.user_id, 'Documents verified', 'OSA verified your documents. You will be scheduled for the GTC examination; watch for your exam schedule.'); return { ok: true };
});
R('POST', '/api/osa/applications/:id/return', ['osa'], ({ params, body }) => {
  const a = appById(params.id); if (!['submitted', 'under_review'].includes(a.status)) throw new E(400, 'Application is not under review.'); need(body, 'remarks');
  run("update applications set status='returned',osa_remarks=? where id=?", body.remarks, a.id);
  notify(a.user_id, 'Application returned: missing documents', body.remarks); return { ok: true };
});

// OSA: GTC
R('GET', '/api/osa/gtc', ['osa'], () => ({
  batches: all('select b.*,(select count(*) from applications where batch_id=b.id) applicants from batches b order by b.id desc'),
  eligible: all(APPL + " and a.status='for_gtc' and a.batch_id is null").map(outApp),
}));
R('GET', '/api/osa/gtc/batches/:id', ['osa'], ({ params }) => ({ items: all(APPL + ' and a.batch_id=? order by a.id', params.id).map(outApp), batch: get('select * from batches where id=?', params.id) }));
R('POST', '/api/osa/gtc/batches', ['osa'], ({ body }) => {
  need(body, 'date', 'venue'); const ids = (body.app_ids || []).map(Number); if (!ids.length) throw new E(400, 'Select at least one applicant.');
  const n = get('select count(*) c from batches').c; const id = insert('insert into batches(name,date,venue,status) values(?,?,?,?)', 'Batch ' + (n + 1), body.date, body.venue, 'Scheduled');
  for (const i of ids) { const a = get("select * from applications where id=? and status='for_gtc' and batch_id is null", i); if (a) { run('update applications set batch_id=? where id=?', id, a.id); notify(a.user_id, 'GTC examination scheduled', `Your psychometric and qualification exam is on ${body.date} at ${body.venue}.`); } }
  return { id };
});
R('POST', '/api/osa/gtc/results', ['osa'], ({ body }) => {
  need(body, 'app_id', 'psych', 'score', 'result', 'received');
  const a = appById(body.app_id); if (a.status !== 'for_gtc' || !a.batch_id) throw new E(400, 'Applicant is not in an exam batch awaiting results.');
  run('update applications set gtc_psych=?,gtc_score=?,gtc_result=?,gtc_received=? where id=?', body.psych, Number(body.score), body.result, body.received, a.id);
  if (body.result === 'Passed') { run("update applications set status='for_evaluation' where id=?", a.id); notify(a.user_id, 'GTC results received', 'You passed the GTC examination. OSA will now evaluate your application.'); }
  else { run("update applications set status='rejected',decision='Failed',fail_stage='GTC Examination',decision_date=?,retention_date=? where id=?", today(), plusYear(), a.id); notify(a.user_id, 'Application result', 'Unfortunately, you did not pass the GTC examination.'); }
  if (!get("select 1 from applications where batch_id=? and status='for_gtc'", a.batch_id)) run("update batches set status='Complete' where id=?", a.batch_id);
  return { ok: true };
});

// OSA: evaluation
R('GET', '/api/osa/evaluation', ['osa'], () => ({ pending: all(APPL + " and a.status='for_evaluation' order by a.id").map(outApp), decided: all(APPL + " and a.decision is not null and a.gtc_result is not null order by a.decision_date desc,a.id desc limit 15").map(outApp) }));
R('POST', '/api/osa/evaluation/:id/verify', ['osa'], ({ params, body }) => {
  const a = appById(params.id); if (a.status !== 'for_evaluation') throw new E(400, 'Not awaiting evaluation.');
  const ec = J(a.eval_checks); ec[body.index] = body.value ? 'Verified' : 'Pending'; run('update applications set eval_checks=? where id=?', JSON.stringify(ec), a.id); return { ok: true };
});
R('POST', '/api/osa/evaluation/:id/decide', ['osa'], ({ params, body }) => {
  const a = appById(params.id); if (a.status !== 'for_evaluation') throw new E(400, 'Not awaiting evaluation.');
  if (!['Approved', 'Rejected'].includes(body.decision)) throw new E(400, 'Choose Approve or Reject.');
  if (body.decision === 'Approved') { const ec = J(a.eval_checks); if (EVAL_ITEMS.some((_, i) => ec[i] !== 'Verified')) throw new E(400, 'Verify all documents and the class schedule before approving.'); }
  const ok = body.decision === 'Approved';
  run('update applications set status=?,decision=?,decision_remarks=?,decision_date=?,fail_stage=?,retention_date=? where id=?', ok ? 'approved' : 'rejected', body.decision, body.remarks || '', today(), ok ? null : 'OSA Evaluation', ok ? null : plusYear(), a.id);
  notify(a.user_id, 'AssistFlow: Your Student Assistant application result', ok ? 'Dear Student, your application has been approved. Please pick up your official evaluation letter at the OSA office and watch for the orientation seminar schedule.' : 'Dear Student, we regret to inform you that your application was not approved. ' + (body.remarks || ''));
  return { ok: true };
});

// OSA: requisitions list is /api/requisitions. Orientation & placement
R('GET', '/api/osa/orientation', ['osa'], () => ({
  seminar: get('select * from seminar order by id desc limit 1'),
  people: all("select a.id app_id,a.app_no,a.status,a.seminar_att,u.first_name,u.last_name,u.course,u.year_level,pl.position_id,pl.trainer,pl.status pstatus,p.title ptitle,p.department pdept from applications a join users u on u.id=a.user_id left join placements pl on pl.app_id=a.id left join positions p on p.id=pl.position_id where a.status in ('approved','placed') order by a.id"),
  positions: all("select p.*,(select count(*) from placements pl where pl.position_id=p.id and pl.status='Pending') pending from positions p order by p.id desc"),
}));
R('POST', '/api/osa/seminar', ['osa'], ({ body }) => {
  need(body, 'title', 'venue', 'date', 'time'); run('delete from seminar');
  insert('insert into seminar(title,venue,date,time,topics,notified) values(?,?,?,?,?,0)', body.title, body.venue, body.date, body.time, 'Policies for student assistants \u2022 Workplace do\u2019s and don\u2019ts \u2022 Position assignment (department / office) \u2022 Time-In / Time-Out procedure'); return { ok: true };
});
R('POST', '/api/osa/seminar/notify', ['osa'], () => {
  const s = get('select * from seminar order by id desc limit 1'); if (!s) throw new E(400, 'Schedule the seminar first.');
  const list = all("select user_id from applications where status in ('approved','placed')");
  list.forEach(a => notify(a.user_id, 'Mandatory orientation seminar', `${s.title} on ${s.date}, ${s.time} at ${s.venue}.`));
  run('update seminar set notified=1 where id=?', s.id); return { count: list.length };
});
R('POST', '/api/osa/seminar/attendance', ['osa'], ({ body }) => { if (!['Present', 'Late', 'Absent'].includes(body.status)) throw new E(400, 'Invalid'); run('update applications set seminar_att=? where id=?', body.status, body.app_id); return { ok: true }; });
R('POST', '/api/osa/placements', ['osa'], ({ body }) => {
  need(body, 'app_id', 'position_id', 'trainer'); const a = appById(body.app_id);
  if (a.status !== 'approved') throw new E(400, 'Only approved applicants awaiting placement can be assigned.');
  const p = get('select * from positions where id=?', body.position_id); if (!p) throw new E(404, 'Position not found');
  const pend = get("select count(*) c from placements where position_id=? and status='Pending' and app_id!=?", p.id, a.id).c;
  if (p.assigned + pend >= p.slots) throw new E(400, 'No open slots left for that position.');
  const ex = get('select * from placements where app_id=?', a.id);
  if (ex) run("update placements set position_id=?,trainer=?,status='Pending' where id=?", p.id, body.trainer, ex.id); else insert('insert into placements(app_id,position_id,trainer,status) values(?,?,?,?)', a.id, p.id, body.trainer, 'Pending');
  return { ok: true };
});
R('POST', '/api/osa/placements/confirm', ['osa'], () => {
  const list = all("select pl.*,a.user_id,p.title,p.department,p.dept_user_id from placements pl join applications a on a.id=pl.app_id join positions p on p.id=pl.position_id where pl.status='Pending'");
  if (!list.length) throw new E(400, 'No pending placements to confirm.');
  for (const x of list) {
    run("update placements set status='Placed',placed_at=? where id=?", today(), x.id); run('update positions set assigned=assigned+1 where id=?', x.position_id); run("update applications set status='placed' where id=?", x.app_id);
    notify(x.user_id, 'Placement confirmed', `You are assigned to ${x.department} as ${x.title}. Trainer: ${x.trainer}.`);
    notify(x.dept_user_id, 'New student assistant assigned', `A student assistant was assigned to ${x.title}.`);
  }
  return { count: list.length };
});

// OSA: attendance
R('GET', '/api/osa/attendance', ['osa'], () => ({
  items: all("select t.*,u.first_name,u.last_name from attendance t join applications a on a.id=t.app_id join users u on u.id=a.user_id order by t.date desc,t.id desc"),
  placed: all("select a.id app_id,u.first_name,u.last_name,p.department from applications a join users u on u.id=a.user_id join placements pl on pl.app_id=a.id join positions p on p.id=pl.position_id where pl.status='Placed'"),
}));
R('POST', '/api/osa/attendance', ['osa'], ({ body }) => {
  need(body, 'app_id', 'date', 'time_in'); const d = get("select p.department from placements pl join positions p on p.id=pl.position_id where pl.app_id=? and pl.status='Placed'", body.app_id);
  if (!d) throw new E(400, 'That student is not placed yet.');
  const st = !body.time_out ? 'No Time-Out' : body.time_in > '08:15' ? 'Late' : 'Complete';
  insert('insert into attendance(app_id,department,date,time_in,time_out,status) values(?,?,?,?,?,?)', body.app_id, d.department, body.date, body.time_in, body.time_out || null, st); return { ok: true };
});
R('POST', '/api/osa/attendance/send', ['osa'], () => {
  const rows = all('select distinct department from attendance where sent=0'); if (!rows.length) throw new E(400, 'No pending records to send.');
  run('update attendance set sent=1 where sent=0');
  rows.forEach(r => all("select dept_user_id id from positions where department=? group by dept_user_id", r.department).forEach(u => notify(u.id, 'Attendance records received', 'OSA sent new student assistant Time-In / Time-Out records.'))); return { departments: rows.length };
});

// OSA: reports, retention, emails, accounts
R('GET', '/api/osa/reports', ['osa'], () => {
  const c = s => get(`select count(*) c from applications where status in (${s})`).c;
  return {
    byStatus: [['New', c("'submitted'")], ['Under review', c("'under_review','returned'")], ['For GTC exam', c("'for_gtc'")], ['For evaluation', c("'for_evaluation'")], ['Approved', c("'approved','placed'")], ['Rejected', c("'rejected'")]],
    byDept: all('select p.department,sum(r.personnel) requested,sum(p.slots) approved,sum(p.assigned) filled from positions p join requisitions r on r.id=p.req_id group by p.department'),
    requested: all("select department,sum(personnel) requested from requisitions where status!='draft' group by department"),
    placement: { approved: c("'approved','placed'"), attendees: get("select count(*) c from applications where seminar_att in ('Present','Late')").c, placed: c("'placed'"), open: get('select coalesce(sum(slots-assigned),0) c from positions').c },
  };
});
R('GET', '/api/osa/retention', ['osa'], () => ({ items: all("select a.id,a.app_no,a.decision,a.decision_date,a.retention_date,a.retention_done,a.fail_stage,u.first_name,u.last_name from applications a join users u on u.id=a.user_id where a.status='rejected' order by a.decision_date desc") }));
R('POST', '/api/osa/retention/:id/confirm', ['osa'], ({ params }) => {
  const a = appById(params.id); if (a.status !== 'rejected' || a.retention_done) throw new E(400, 'Record is not eligible (still active or already processed).');
  delFile(a.file_path);
  run("update users set first_name='Anonymized',last_name='Applicant',contact=null,address=null,dob=null,photo=null,email='anon-'||id||'@removed.invalid',active=0,pass='' where id=?", a.user_id);
  run('update applications set retention_done=1,file_path=null,file_name=null where id=?', a.id); return { ok: true };
});
R('GET', '/api/osa/emails', ['osa'], () => ({ items: all('select id,email_to,title,email_status,created_at from notifications order by id desc limit 100'), live: !!process.env.RESEND_API_KEY }));
R('GET', '/api/osa/accounts', ['osa'], () => ({ items: all("select id,email,role,first_name,last_name,dept_name,title from users where role!='student' and active=1 order by role,id") }));
R('POST', '/api/osa/accounts', ['osa'], ({ body }) => {
  need(body, 'role', 'email', 'password', 'first_name', 'last_name');
  if (!['department', 'sasp', 'osa'].includes(body.role)) throw new E(400, 'Invalid role');
  if (body.role === 'department') need(body, 'dept_name');
  if (String(body.password).length < 8) throw new E(400, 'Password must be at least 8 characters.');
  if (get('select 1 from users where lower(email)=?', String(body.email).toLowerCase())) throw new E(409, 'Email already in use.');
  insert('insert into users(email,pass,role,first_name,last_name,dept_name,title,created_at) values(?,?,?,?,?,?,?,?)', String(body.email).trim().toLowerCase(), hash(String(body.password)), body.role, body.first_name, body.last_name, body.dept_name, body.title, now()); return { ok: true };
});

// ---------- server ----------
const PUB = path.join(__dirname, 'public');
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) {
      const user = currentUser(req);
      const r = routes.find(r => r.m === req.method && r.re.test(url.pathname));
      if (!r) throw new E(404, 'Not found');
      if (r.roles) { if (!user) throw new E(401, 'Please log in.'); if (r.roles !== 'any' && !r.roles.includes(user.role)) throw new E(403, 'Not allowed for your role.'); }
      const params = url.pathname.match(r.re).groups || {};
      const body = ['POST', 'PUT'].includes(req.method) ? await readBody(req) : {};
      const out = await r.fn({ user, params, body, q: Object.fromEntries(url.searchParams), req, res });
      if (out === undefined) return;
      const h = out._h; if (h) delete out._h;
      json(res, 200, out, h);
    } else {
      let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
      let full = path.join(PUB, p === '/' || p === '\\' ? 'index.html' : p);
      if (!full.startsWith(PUB) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) full = path.join(PUB, 'index.html');
      res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      fs.createReadStream(full).pipe(res);
    }
  } catch (e) {
    if (!res.headersSent) json(res, e.s || 500, { error: e.s ? e.message : 'Server error' });
    if (!e.s) console.error(e);
  }
}).listen(PORT, () => console.log('AssistFlow running on http://localhost:' + PORT));
