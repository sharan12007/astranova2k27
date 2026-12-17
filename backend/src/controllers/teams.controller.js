/* ==================================================================
   Teams: the captain (who paid) adds up to 3 friends by their Google
   email. The friend sees the request in the app after signing in and
   accepts or declines. Accepting gives them their own ticket + QR.

   GET  /api/me/invites                 requests waiting for me
   POST /api/teams/:order_id/invite     { email }   captain only
   POST /api/teams/:order_id/remove     { email }   captain only
   POST /api/teams/:order_id/accept                 the invited person
   POST /api/teams/:order_id/decline                the invited person
   ================================================================== */
const auth = require('../services/auth.service');
const store = require('../services/store');
const { HttpError } = require('../utils/errors');
const { ORDER_ID_RE } = require('../utils/ids');

const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);

function orderIdOf(req) {
  const id = String(req.params.order_id || '');
  if (!ORDER_ID_RE.test(id)) throw new HttpError(400, 'order_id: invalid');
  return id;
}

function emailOf(req) {
  const email = String((req.body && req.body.email) || '').trim().toLowerCase().slice(0, 120);
  if (!email) throw new HttpError(400, 'email: required');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'email: please enter a valid Google email');
  return email;
}

const myInvites = wrap(async (req, res) => {
  const user = await auth.requireUser(req);
  res.set('Cache-Control', 'no-store');
  res.json({ invites: await store.listInvites(user.email) });
});

const invite = wrap(async (req, res) => {
  const user = await auth.requireUser(req);
  const orderId = orderIdOf(req);
  const email = emailOf(req);
  await store.inviteMember(orderId, user.id, email);
  console.log('[teams] request sent', { order_id: orderId });
  res.json({ ok: true });
});

const remove = wrap(async (req, res) => {
  const user = await auth.requireUser(req);
  const orderId = orderIdOf(req);
  const email = emailOf(req);
  await store.removeMember(orderId, user.id, email);
  console.log('[teams] member removed', { order_id: orderId });
  res.json({ ok: true });
});

const accept = wrap(async (req, res) => {
  const user = await auth.requireUser(req);
  const orderId = orderIdOf(req);
  const profile = await auth.getProfile(user);
  if (!profile) throw new HttpError(400, 'please complete your profile (name, college, phone) first');
  await store.upsertParticipant(user, profile);
  await store.acceptInvite(orderId, user);
  console.log('[teams] request accepted', { order_id: orderId });
  res.json({ ok: true, order_id: orderId });
});

const decline = wrap(async (req, res) => {
  const user = await auth.requireUser(req);
  const orderId = orderIdOf(req);
  await store.declineInvite(orderId, user.email);
  console.log('[teams] request declined', { order_id: orderId });
  res.json({ ok: true });
});

module.exports = { myInvites, invite, remove, accept, decline };
