# AssistFlow – NCF Student Assistant Application & Placement System (working prototype)

Four role-based portals (Student, Department/Office, SASP, OSA) following the Figma design and the system flow in the proposal.
Zero dependencies: Node.js 22.13+ with built-in SQLite. No `npm install` needed.

## Run locally
```bash
node --no-warnings server.js      # or: npm start
# open http://localhost:3000
```
Data is stored in `./data/` (SQLite + uploaded PDFs). **Delete the `data` folder to reset to a clean demo.**

## Demo accounts (password `ncf12345`)
| Role | Email |
|---|---|
| Student | student@ncf.edu.ph (also student2@ncf.edu.ph) |
| Department – CCS | ccs@ncf.edu.ph (also library@ncf.edu.ph) |
| SASP Committee | sasp@ncf.edu.ph |
| OSA Admin | osa@ncf.edu.ph |

Students can also self-register (NCF email required). OSA creates Department/SASP/OSA accounts under **Accounts**.

## Presentation walkthrough (follows the proposal flow)
1. **Department**: Create Requisition → e-sign both signatures → Submit to SASP.
2. **SASP**: Requisition Review → mark the 5 signatures → Forward to OSA (or Return to Department).
3. **OSA**: Department Requisitions → Review → Approve → Send Notification Letter (creates open positions).
4. **Student**: Apply (3 steps, upload one PDF) → Submit to OSA.
5. **OSA**: Student Applications → Review → verify checklist → Send to GTC. GTC Coordination → Schedule exam batch → Record GTC Results (Passed). Evaluation & Results → verify items → Approve → Send Notification Email.
6. **OSA**: Orientation & Placement → schedule seminar → Notify approved SAs → mark attendance → assign position + trainer → Confirm placement.
7. **OSA**: Attendance → Add record → Send to Departments. Department sees it under Attendance Records.
8. **OSA**: Reports (summary, Data Retention confirm/anonymize, Email Logs). The bell icon shows each user's notifications.

## Deploy with your own domain
**Option A – Render.com (easiest)**
1. Push this folder to a GitHub repo. New → Web Service → connect repo. Runtime: Node. Build command: *(empty)*. Start command: `npm start`.
2. (Recommended for the demo) Add a Disk mounted at `/data` and env var `DATA_DIR=/data`, otherwise data resets on each deploy/restart (fine for a fresh demo, the seed accounts are recreated).
3. Settings → Custom Domains → add your domain, then create the DNS records Render shows (CNAME for `www`, A/ALIAS for the root). HTTPS is automatic.

**Option B – any VPS (DigitalOcean, etc.)** – install Node 22, run `PORT=3000 DATA_DIR=/var/assistflow node server.js` under `pm2`/systemd, and put Caddy in front for automatic HTTPS:
```
yourdomain.com {
  reverse_proxy localhost:3000
}
```
**Option C – Docker/Railway/Fly.io**: a `Dockerfile` is included (mount a volume at `/data`).

## Optional: real emails
Set `RESEND_API_KEY` (and `MAIL_FROM`) and notifications are sent through Resend. Without it, emails are simulated: they are logged and shown as *Delivered* (OSA ▸ Reports ▸ Email Logs).

## Notes / decisions
- Backend = Node + SQLite instead of Next.js + Supabase, to keep the prototype simple and deployable anywhere. The data model mirrors the proposal's entities (users, applications, requisitions, positions, placements, notifications/email logs, etc.).
- Where the PDF and the Figma differ, the Figma flow was followed: Department → SASP (signature check) → OSA (decision + letter); GTC results and final evaluation are handled by OSA (SASP reviews requisitions only).
- Role-based access control is enforced on the server for every endpoint (e.g. a student calling an OSA endpoint gets 403).
