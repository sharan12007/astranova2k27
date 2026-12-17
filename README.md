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

Prices live in `backend/src/config/catalog.js`. Turn the ₹1 test event off before launch with `TEST_EVENT_ENABLED = false`
(and remove the TEST EVENT card at the end of the events list in `frontend/index.html`).
