# Astranova 2K27

Two separate projects:

- `frontend/` is the website (static HTML/JS). Deploy it as it is.
- `backend/` is the payments API (Node + Express + PayU + PostgreSQL). Deploy it separately (Railway).

The website has **one address: https://astranova2k27.com**. Pages opened on the Railway or `www` address jump there,
because a Google sign-in belongs to one address. Payments use **PayU Hosted Checkout** only. Every REGISTER button on the site opens `passes.html`.

## Run on your computer

1. Backend:
   ```
   cd backend
   npm install
   copy .env.example .env
   ```
   Open `backend/.env` and fill in the PayU **test** key and salt, `APP_BASE_URL=http://localhost:4000`,
   `FRONTEND_URL=http://localhost:5173` and a `DATABASE_URL` (Railway → Postgres → Connect → Public Network).
   `.env` is git-ignored: never commit it.
   ```
   npm start
   ```
   Check it: open http://localhost:4000/api/passes in a browser.

2. Frontend, in a second terminal:
   ```
   cd frontend
   npx serve -l 5173 .
   ```
   Open http://localhost:5173/profile.html. On localhost the frontend talks to http://localhost:4000 automatically.
   Supabase → Authentication → URL Configuration → Redirect URLs must include `http://localhost:5173/profile.html`.

## PayU passes and QR tickets (test mode)

Flow: **Sign in with Google → save profile (name, college, phone) → `passes.html` → pick a pass → PayU test page → back to `team.html` with the team QR.**

### Railway setup (once)

1. Project → **+ New → Database → Add PostgreSQL**.
2. Backend service → **Variables**:
   - **Add Reference → Postgres → `DATABASE_URL`** (no copying of passwords).
   - `PAYU_MERCHANT_KEY`, `PAYU_MERCHANT_SALT` (PayU **test** values first)
   - `PAYU_ENV=test`, `PAYU_HASH_MODE=v1`
   - `APP_BASE_URL` = this backend's public address, e.g. `https://lucky-vibrancy-production-d01a0fc2.up.railway.app`
   - `FRONTEND_URL` = the website, e.g. `https://astranova2k27.com`
   - `ALLOWED_ORIGINS` = every website address that calls the API, e.g.
     `https://astranova2k27.com,https://www.astranova2k27.com,https://astranova2k27-production.up.railway.app,http://localhost:5173`
   - `ADMIN_EMAILS` = your Google email(s), comma separated, for `admin.html`
3. Redeploy. The log should show `[db] tables ready` and `[startup] PayU mode: test`.
   The tables are created by the backend itself from `backend/src/db/schema.sql`. You can also paste that file into
   Railway → Postgres → **Data → Query** and run it; it is safe to run again.

Never put the key or salt in a file, in the frontend, or in a chat. To go live: set the **production** key, salt and
`PAYU_ENV=production` together, and change the prices in the `pass_types` table.

### How teams work

1. A player signs in with Google, saves the profile and **pays for a pass** → a **team** is created with **one team QR**.
2. The captain adds up to **3 friends by Google email**. They accept on `passes.html` after signing in, then see the same team QR.
3. Buying **another pass** adds it to the **same team and QR**; its events unlock in the team planner.
4. **Team planner** (`team.html`): for each event the captain ticks who plays, within the event's size
   (one entry per team per event; Competitive Programming: one solo entry per member).
5. Everything **locks at `planner_lock_at`** (default 7 Jan 2027, 11:59 PM IST; to change it, edit `planner_lock_at` in the `app_settings` table).
   Events a team left empty then get the whole team, cut to the size limit.
6. A person may be in several teams (e.g. captain of one, member of another) and sees only the teams they belong to.

### Event day (staff)

| Page | Who | What |
|---|---|---|
| `scanner.html` | volunteers, coordinators | Pick **Gate · Day 1/2** or **event · round**, scan the team QR (or search the team) |
| `results.html` | coordinators | Mark entries **qualified / not qualified / disqualified**, then **publish** |
| `admin.html` | admins (`ADMIN_EMAILS`) | Dashboard (read only) and staff access: who scans, who approves results; CSV team lists |

- **Gate:** one check-in per person per day; a second scan shows "entered at …".
- **Event desk:** if a team has the pass but nobody was planned for that event, the scanner lists the team and the
  volunteer ticks who is playing (size rules apply); the entry is made and checked in to Round 1 at once.
- **Event desk:** one check-in per entry per round. Round 2+ only for entries qualified in the round before;
  disqualified entries are blocked. Coordinators can undo a check-in.
- Online rounds (Hackathon Round 1) have no check-in: the coordinator qualifies teams on `results.html`.

### Tables

| Table | What it holds |
|---|---|
| `pass_types`, `pass_events` | The passes (Flagship is hidden until decided) and which events each covers |
| `events`, `event_rounds` | Event sizes (`min_size`, `max_size`, `max_entries`, `capacity`) and rounds (times, `max_qualifiers`, `online`) |
| `participants` | Copy of each player's profile |
| `orders`, `payment_attempts` | Each pass payment (linked to a team) and every PayU try |
| `teams`, `team_people` | Team, its QR secret, captain and members (invited / accepted / declined / removed) |
| `entries`, `entry_members` | Who plays which event for each team |
| `entry_rounds` | Check-in time and result for each entry and round |
| `gate_checkins` | Gate entry per person per day |
| `staff`, `audit_log` | Staff roles and every staff action |
| `event_access` (view) | Email → events they play (for the CTF site) |

Event sizes and rounds came from the ASTRANOVA 2K27 event workflow documents (migration 2 in
`backend/src/db/migrations.js`). After that, change them directly in the tables.

Who may enter the CTF (for the CTF site later):
```sql
select email, full_name, team_name from event_access where event_id = 'capture-the-flag' order by email;
select exists (select 1 from event_access where email = lower('someone@gmail.com') and event_id = 'capture-the-flag');
```

### API routes

| Route | What it does |
|---|---|
| `GET /api/passes` | Passes on sale (public) |
| `POST /api/orders` · `GET /api/orders/:id` | Start a pass order · its status and team after PayU |
| `POST /api/payu/initiate` · `GET /api/payu/verify/:order_id` | PayU form fields · ask PayU's Verify API |
| `POST /api/payu/success`, `/failure` | PayU surl / furl (through the browser) |
| `GET /api/me/teams`, `/api/me/invites` | My teams · requests waiting for me |
| `GET /api/teams/:id` · `PATCH` | Team page (QR, people, passes, events, entries) · rename |
| `POST /api/teams/:id/invite`, `remove`, `accept`, `decline` | Requests |
| `PUT /api/teams/:id/plan` | `{ event_id, entries: [[email…]] }` captain sets who plays |
| `GET /api/staff/me`, `/api/staff/search?q=` | Staff role and events · find a team |
| `POST /api/scan/lookup`, `gate`, `event`, `undo-event`, `undo-gate` | Scanner |
| `GET/POST /api/results/:event/:round` · `…/publish` | Results |
| `/api/admin/*` | Overview, staff, teams, `export.csv` |

### PayU troubleshooting

| Problem | Likely cause | What to check |
|---|---|---|
| PayU page says invalid hash / does not open | Wrong key or salt, or test key with production URL | Re-check the Railway variables (do not share them); `PAYU_ENV` must match the key |
| Back on the site but "payment failed" while money was taken | Callback hash did not match and Verify could not confirm yet | Open the ticket link again or press CHECK AGAIN (it calls `/api/payu/verify/:order_id`) |
| Order stays pending | Callback lost or PayU still processing | Same as above; logs show `[payu] verify_payment answered` |
| Verify fails in test | PayU test verify address | Set `PAYU_VERIFY_URL=https://test.payu.in/merchant/postservice?form=2` |
| "network error" / 403 "origin not allowed" | Website address not in `ALLOWED_ORIGINS` | The log shows `[cors] blocked origin …`; add that exact address (comma separated, no trailing `/`) |
| 500 "payment provider misconfigured" | A PayU variable is missing | Railway log names the missing variable |
| 500/503 database | `DATABASE_URL` not referenced | Add the reference variable from the Postgres service |

Logs show order id, txnid and status only — never the key, salt, hashes, email or phone.
