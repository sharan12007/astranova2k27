/* ==================================================================
   Passes, orders and tickets for the signed-in player.
   GET  /api/passes              the 4 passes, prices and their events (public)
   POST /api/orders              { pass_id } → an order to pay (signed in, profile saved)
   GET  /api/me/orders           my orders
   GET  /api/me/tickets          my valid tickets (as captain or team member)
   GET  /api/tickets/:order_id   my ticket for that order, with its QR code and team
   ================================================================== */
const env = require('../config/env');
const auth = require('../services/auth.service');
const store = require('../services/store');
const { ticketQr } = require('../services/qr.service');
const { HttpError } = require('../utils/errors');
const { ORDER_ID_RE } = require('../utils/ids');

const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);

const list = wrap(async (req, res) => {
  const passes = await store.listPasses();
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ currency: 'INR', mode: env.payuEnv(), passes });
});

const createOrder = wrap(async (req, res) => {
  const user = await auth.requireUser(req);
  const passId = String((req.body && req.body.pass_id) || '').trim().slice(0, 40);
  if (!passId) throw new HttpError(400, 'pass_id: required');
  const pass = await store.findPass(passId);
  if (!pass) throw new HttpError(400, 'pass_id: unknown pass');

  const profile = await auth.getProfile(user);
  if (!profile) throw new HttpError(400, 'please complete your profile (name, college, phone) first');
  await store.upsertParticipant(user, profile);

  if (await store.hasPaidPass(user.id, pass.id) || await store.holdsPass(user.email, pass.id)) {
    throw new HttpError(409, 'you already have this pass');
  }

  const order = (await store.findReusableOrder(user.id, pass)) || (await store.createOrder(user, pass));
  console.log('[orders] ready', { order_id: order.id, pass_id: pass.id, status: order.status });
  res.json({ order_id: order.id, pass: { id: pass.id, title: pass.title }, amount: order.amount, currency: 'INR' });
});

const myOrders = wrap(async (req, res) => {
  const user = await auth.requireUser(req);
  res.json({ orders: await store.listOrdersForUser(user.id) });
});

const myTickets = wrap(async (req, res) => {
  const user = await auth.requireUser(req);
  res.set('Cache-Control', 'no-store');
  res.json({ tickets: await store.listMyTickets(user.id) });
});

const ticket = wrap(async (req, res) => {
  const user = await auth.requireUser(req);
  const orderId = String(req.params.order_id || '');
  if (!ORDER_ID_RE.test(orderId)) throw new HttpError(400, 'order_id: invalid');
  const order = await store.getOrder(orderId);
  if (!order) throw new HttpError(404, 'order not found');
  const isCaptain = String(order.user_id).toLowerCase() === String(user.id).toLowerCase();
  if (isCaptain && order.status !== 'paid') {
    return res.status(409).json({ error: 'payment not confirmed yet', status: order.status });
  }
  const t = await store.getTicketForUser(orderId, user.id);
  if (!t) throw new HttpError(404, 'ticket not found');
  const team = await store.getTeam(orderId);
  res.set('Cache-Control', 'no-store');
  res.json({
    ticket_id: t.id,
    order_id: t.order_id,
    status: t.status,
    role: t.role,
    pass: { id: t.pass_id, title: t.pass_title },
    events: t.events,
    name: t.full_name,
    college: t.college,
    email: t.email,
    amount: order.amount,
    issued_at: t.created_at,
    qr: t.status === 'valid' ? await ticketQr(t.code) : null,
    team: {
      max: store.TEAM_MAX,
      captain: { name: team.full_name, college: team.college },
      members: team.members.map(m => ({
        email: m.email,
        name: m.full_name || null,
        status: m.status // invited | accepted
      }))
    }
  });
});

module.exports = { list, createOrder, myOrders, myTickets, ticket };
