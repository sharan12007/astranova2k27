# Astranova 2K27

Two separate projects:

- `frontend/` is the website (static HTML/JS). Deploy it as it is.
- `backend/` is the payments API (Node + Express + Razorpay). Deploy it separately.

## Test the ₹1 payment on your computer

1. Backend:
   ```
   cd backend
   npm install
   copy .env.example .env
   ```
   Open `backend/.env` and fill in `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` with your Razorpay **test** keys.
   It is git-ignored: never commit it. For the live site, set the keys in your host's environment settings instead.
   ```
   npm start
   ```
   It should say `Astranova payments API on http://localhost:4000/api`.
   Check it: open http://localhost:4000/api/events in a browser.

2. Frontend, in a second terminal:
   ```
   cd frontend
   npx serve -l 5173 .
   ```
   Open http://localhost:5173. On localhost the frontend talks to http://localhost:4000 automatically.

3. Scroll to Events, click **PAY ₹1** on the **TEST EVENT** card, fill in the form, then pay with
   UPI `success@razorpay` (or a test card from https://razorpay.com/docs/payments/payments/test-card-details/).
   You should get the pass, and the payment appears in Razorpay Dashboard → Test Mode → Transactions.

## Deploy

- **Backend on Vercel:** import the `backend` folder as its own project. In Settings → Environment Variables add
  `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `ALLOWED_ORIGINS` (your frontend URLs, e.g. `https://astranova2k27.com,https://www.astranova2k27.com`).
  The API is then at `https://<backend-project>.vercel.app/api/...`.
- **Frontend:** put that backend URL into `frontend/js/config.js` (`apiBase`), then deploy `frontend` as before.

## API

| Route | What it does |
|---|---|
| `GET /api/health` | Is the server up |
| `GET /api/events` | Event menu and prices (paise) |
| `POST /api/create-order` | `{ event_id, reg:{id,name,email,phone,college} }` → Razorpay order |
| `POST /api/verify-payment` | `{ razorpay_payment_id, razorpay_order_id, razorpay_signature }` → `{ ok:true }` only if the signature is valid |
| `GET /api/order-status/:order_id` | Payments recorded for an order |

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
| `tickets` | One per paid order: ticket id, secret QR code, holder details, pass |
| `event_access` (view) | Gmail → events allowed, from valid tickets |

Who may enter the CTF (for the CTF site later):
```sql
select email, full_name, college from event_access where event_id = 'capture-the-flag' order by email;
-- one person:
select exists (select 1 from event_access where email = lower('someone@gmail.com') and event_id = 'capture-the-flag');
```

### PayU API routes

| Route | What it does |
|---|---|
| `GET /api/passes` | The 4 passes, prices and events (public) |
| `POST /api/orders` | `{ pass_id }` → `{ order_id, amount }` (Google sign-in token, saved profile) |
| `POST /api/payu/initiate` | `{ order_id }` → `{ action, params }`; the page posts these to PayU as a form |
| `POST /api/payu/success`, `/api/payu/failure` | PayU's surl / furl (called by PayU through the browser) |
| `GET /api/payu/verify/:order_id` | Asks PayU's Verify Payment API; settles a stuck order |
| `GET /api/me/orders` | My orders and ticket ids |
| `GET /api/tickets/:order_id` | My ticket with its QR (PNG data URL) once paid |
| `GET /api/scan/:code` | For the scanner later: header `X-Scanner-Key`; `:code` is what the QR holds |

The QR holds only `ASTRANOVA27:<random code>`. The scanner sends it to `/api/scan/…` to see who it belongs to.

### PayU troubleshooting

| Problem | Likely cause | What to check |
|---|---|---|
| PayU page says invalid hash / does not open | Wrong key or salt, or test key with production URL | Re-check the Railway variables (do not share them); `PAYU_ENV` must match the key |
| Back on the site but "payment failed" while money was taken | Callback hash did not match and Verify could not confirm yet | Open the ticket link again or press CHECK AGAIN (it calls `/api/payu/verify/:order_id`) |
| Order stays pending | Callback lost or PayU still processing | Same as above; logs show `[payu] verify_payment answered` |
| Verify fails in test | PayU test verify address | Set `PAYU_VERIFY_URL=https://test.payu.in/merchant/postservice?form=2` |
| 403 "origin not allowed" | Website address not in `ALLOWED_ORIGINS` | Add it (comma separated) |
| 500 "payment provider misconfigured" | A PayU variable is missing | Railway log names the missing variable |
| 500/503 database | `DATABASE_URL` not referenced | Add the reference variable from the Postgres service |

Logs show order id, txnid and status only — never the key, salt, hashes, email or phone.

Prices live in `backend/src/config/catalog.js`. Turn the ₹1 test event off before launch with `TEST_EVENT_ENABLED = false`
(and remove the TEST EVENT card at the end of the events list in `frontend/index.html`).
