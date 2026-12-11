'use strict';
// ===== SASP portal =====
P.sasp.dashboard = async () => {
  const s = await api('/sasp/summary'), { items } = await api('/requisitions');
  const needs = items.filter(r => ['submitted', 'under_sasp'].includes(r.status));
  return head('Dashboard', 'SASP Committee · Requisition review only') + info('SASP handles requisitions only. It does not evaluate students.') +
    `<div class="grid g4" style="margin-bottom:16px">${stat('Needs action', s.needs)}${stat('Forwarded to OSA', s.forwarded)}${stat('Returned to departments', s.returned)}${stat('Missing Chairperson signature', s.missingChair)}</div>` + card(`<h2>Needs action</h2>${saspTable(needs)}`);
};
const saspTable = items => tbl(['Date', 'Department / Office', 'Position', 'No. Needed', 'Date Needed', 'Signature status', ''], items.map(r => [dt(r.submitted_at), esc(r.department), esc(r.position_title), r.personnel, dt(r.date_needed), pill(`${r.signed} of 5 signed`, r.signed === 5 ? 'green' : 'amber'), `<a class="btn o sm" href="#/review/${r.id}">Review</a>`]), 'Nothing to review.');
P.sasp.review = async id => {
  if (!id) {
    const { items } = await api('/requisitions'), t = ST.sreq || 'needs';
    const f = { needs: r => ['submitted', 'under_sasp'].includes(r.status), fwd: r => ['forwarded', 'approved', 'rejected'].includes(r.status), ret: r => r.status === 'returned', all: () => true }[t];
    return head('Requisition Review', 'Review each requisition form, then forward it to OSA.') + tabs([['needs', 'Needs action'], ['fwd', 'Forwarded to OSA'], ['ret', 'Returned'], ['all', 'All']], t, 'sreq') + card(saspTable(items.filter(f)));
  }
  await api(`/requisitions/${id}/open`, 'POST'); const { req: r } = await api('/requisitions/' + id), open = ['submitted', 'under_sasp'].includes(r.status);
  const sg = card(`<h2>SASP Committee Approval</h2>${open ? info('Mark each member’s signature as received. Forward to OSA only when all 5 are complete; otherwise return it to the department.') : ''}<div class="grid g5">${META.signers.map(([k, l]) => `<div class="signer"><small>${esc(l)}</small>${sigStat(r, k)}${open ? `<button class="btn o sm" data-act="sign" data-id="${r.id}" data-k="${k}" data-v="${r.sigs[k] ? '' : '1'}">${r.sigs[k] ? 'Remove signature' : 'Mark as signed'}</button>` : ''}</div>`).join('')}</div>`);
  const acts = open ? `<div class="right"><button class="btn o" data-act="returnReq" data-id="${r.id}">Return to Department</button><button class="btn" data-act="fwdReq" data-id="${r.id}" ${r.signed < 5 ? 'disabled title="All 5 signatures required"' : ''}>Forward to OSA</button></div>` : '';
  return head('Review: ' + esc(r.position_title), `${esc(r.department)} · ${reqPill(r.status)}`, '<a class="btn o" href="#/review">← Back</a>') + sg + reqDetail(r, true) + acts;
};
A.sign = async t => { await api(`/requisitions/${t.dataset.id}/sign`, 'POST', { key: t.dataset.k, value: !!t.dataset.v }); route(); };
A.fwdReq = async t => { await api(`/requisitions/${t.dataset.id}/forward`, 'POST'); toast('Forwarded to OSA', 'ok'); go('#/review'); };
A.returnReq = t => modal(`<h2>Return to Department</h2><p class="mu">Tell the department what is missing (e.g. which signature).</p><form data-form="returnReq" data-id="${t.dataset.id}" class="f"><textarea name="reason" required placeholder="e.g. Chairperson signature missing"></textarea><div class="right"><button type="button" class="btn o" data-act="closeModal">Cancel</button><button class="btn r">Return to Department</button></div></form>`);
F.returnReq = async (v, f) => { await api(`/requisitions/${f.dataset.id}/return`, 'POST', v); closeModal(); toast('Returned to department', 'ok'); go('#/review'); };
P.sasp.log = async () => { const { items } = await api('/sasp/log'); return head('Decision Log', 'History of SASP actions on requisitions.') + card(tbl(['Date', 'Department / Office', 'Decision', 'Remarks'], items.map(x => [dt(x.date), esc(x.department), pill(x.decision, x.decision === 'Returned' ? 'amber' : 'green'), esc(x.remarks)]), 'No decisions yet.')); };
