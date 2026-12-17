# Astranova 2K27

Two separate projects:

- `frontend/` is the website (static HTML/JS). Deploy it as it is.
- `backend/` is the payments API (Node + Express + PayU + PostgreSQL). Deploy it separately (Railway).

Payments use **PayU Hosted Checkout** only. Every REGISTER button on the site opens `passes.html`.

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

Flow: **Sign in with Google → save profile (name, college, phone) → `passes.html` → pick a pass → PayU test page → back to `ticket.html` with a QR code.**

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
   - `SCANNER_KEY` = a long random password (only for the scanner, later)
3. Redeploy. The log should show `[db] tables ready` and `[startup] PayU mode: test`.
   The tables are created by the backend itself from `backend/src/db/schema.sql`. You can also paste that file into
   Railway → Postgres → **Data → Query** and run it; it is safe to run again.

Never put the key or salt in a file, in the frontend, or in a chat. To go live: set the **production** key, salt and
`PAYU_ENV=production` together, and change the prices in the `pass_types` table.

### Tables

| Table | What it holds |
|---|---|
| `pass_types` | The 4 passes: `tech`, `non-tech`, `hackathon`, `flagship`, with price (rupees). Starts at ₹1.00 for testing |
| `events` | Every event and its category |
| `pass_events` | Which events each pass covers (FLAGSHIP starts as every event — edit if needed) |
| `participants` | Copy of the player's profile (Google user id, Gmail, name, college, phone) |
| `orders` | One person buying one pass: amount, status `pending` / `paid` / `failed`, latest PayU `txnid` |
| `payment_attempts` | Every try to pay (a retry gets a new `txnid`) |
| `tickets` | One for the captain and one for each team member who accepted: ticket id, secret QR code, holder details, pass, role |
| `team_members` | Team requests: Google email, status `invited` / `accepted` / `declined` / `removed` |
| `event_access` (view) | Gmail → events allowed, from valid tickets |

Who may enter the CTF (for the CTF site later):
```sql
select email, full_name, college from event_access where event_id = 'capture-the-flag' order by email;
-- one person:
select exists (select 1 from event_access where email = lower('someone@gmail.com') and event_id = 'capture-the-flag');
```

### Teams (up to 4 people, one payment)

1. The captain pays for a pass, then opens the ticket and adds up to 3 friends by their **Google email**.
2. The friend signs in with that Google account. The request shows on `passes.html` → **ACCEPT** or **DECLINE**.
3. On accept the friend gets their **own ticket and QR** (no payment) and appears in `event_access`.
4. The captain can cancel a waiting request or remove a member; the removed member's QR stops working.
   A person can hold only one ticket per pass (their own or through one team).

### PayU API routes

| Route | What it does |
|---|---|
| `GET /api/passes` | The 4 passes, prices and events (public) |
| `POST /api/orders` | `{ pass_id }` → `{ order_id, amount }` (Google sign-in token, saved profile) |
| `POST /api/payu/initiate` | `{ order_id }` → `{ action, params }`; the page posts these to PayU as a form |
| `POST /api/payu/success`, `/api/payu/failure` | PayU's surl / furl (called by PayU through the browser) |
| `GET /api/payu/verify/:order_id` | Asks PayU's Verify Payment API; settles a stuck order |
| `GET /api/me/orders` | My orders |
| `GET /api/me/tickets` | My valid tickets (captain or team member) |
| `GET /api/me/invites` | Team requests waiting for me |
| `POST /api/teams/:order_id/invite` | `{ email }` captain sends a request |
| `POST /api/teams/:order_id/remove` | `{ email }` captain cancels a request or removes a member |
| `POST /api/teams/:order_id/accept` / `decline` | The invited person answers |
| `GET /api/tickets/:order_id` | My ticket for that order with its QR (PNG data URL) and the team list |
| `GET /api/scan/:code` | For the scanner later: header `X-Scanner-Key`; `:code` is what the QR holds |

The QR holds only `ASTRANOVA27:<random code>`. The scanner sends it to `/api/scan/…` to see who it belongs to.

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
