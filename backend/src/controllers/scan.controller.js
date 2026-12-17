/* ==================================================================
   READY FOR THE SCANNER (not used by any page yet).
   GET /api/scan/:code   header  X-Scanner-Key: <SCANNER_KEY>
   :code is what the QR holds ("ASTRANOVA27:<code>", URL-encoded) or just <code>.
   Returns the ticket holder, pass and allowed events. Read-only: it
   does not check anyone in yet.
   ================================================================== */
const crypto = require('crypto');
const env = require('../config/env');
const store = require('../services/store');
const { codeFromScan } = require('../services/qr.service');
const { HttpError } = require('../utils/errors');
const { TICKET_CODE_RE } = require('../utils/ids');

const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);
const digest = s => crypto.createHash('sha256').update(String(s), 'utf8').digest();

function checkScanner(req) {
  const expected = env.scannerKey();
  if (!expected) {
    console.error('[scan] missing environment variable: SCANNER_KEY');
    throw new HttpError(503, 'scanner is not set up');
  }
  const given = req.get('x-scanner-key') || '';
  if (!given || !crypto.timingSafeEqual(digest(given), digest(expected))) throw new HttpError(401, 'scanner key required');
}

const lookup = wrap(async (req, res) => {
  checkScanner(req);
  const code = codeFromScan(req.params.code);
  if (!TICKET_CODE_RE.test(code)) throw new HttpError(400, 'not an Astranova ticket');
  const t = await store.getTicketByCode(code);
  if (!t) throw new HttpError(404, 'ticket not found');
  res.set('Cache-Control', 'no-store');
  res.json({
    valid: t.status === 'valid',
    ticket_id: t.id,
    status: t.status,
    role: t.role,
    pass: { id: t.pass_id, title: t.pass_title },
    events: t.events,
    name: t.full_name,
    college: t.college,
    email: t.email,
    phone: t.phone,
    checked_in_at: t.checked_in_at,
    issued_at: t.created_at
  });
});

module.exports = { lookup };
