/* ==================================================================
   Passes and orders for the signed-in player.
   GET  /api/passes            the passes on sale, prices and their events (public)
   POST /api/orders            { pass_id } → an order to pay. The pass joins the
                               buyer's own team (created on the first payment).
   GET  /api/me/orders         my orders
   GET  /api/orders/:order_id  status of my order and its team (after PayU)
   ================================================================== */
const env = require('../config/env');
const db = require('../db');
const auth = require('../services/auth.service');
const store = require('../services/store');
const teams = require('../services/teams.service');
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
  if (await teams.isLocked()) throw new HttpError(409, 'registration is closed');

  const profile = await auth.getProfile(user);
  if (!profile) throw new HttpError(400, 'please complete your profile (name, college, phone) first');
  await store.upsertParticipant(user, profile);

  // The pass goes to the buyer's own team: block a pass it already has, or one adding no new event.
  const teamId = await teams.ownTeamId(user.id);
  if (teamId) {
    if ((await teams.teamPassIds(teamId)).includes(pass.id)) throw new HttpError(409, 'your team already has this pass');
    const have = await teams.teamEventIds(teamId);
    const { rows } = await db.query('select event_id from pass_events where pass_id = $1', [pass.id]);
    if (rows.length && rows.every(r => have.has(r.event_id))) throw new HttpError(409, 'your team already has every event in this pass');
  }

  const order = (await store.findReusableOrder(user.id, pass)) || (await store.createOrder(user, pass));
  console.log('[orders] ready', { order_id: order.id, pass_id: pass.id, status: order.status });
  res.json({ order_id: order.id, pass: { id: pass.id, title: pass.title }, amount: order.amount, currency: 'INR' });
});

const myOrders = wrap(async (req, res) => {
  const user = await auth.requireUser(req);
  res.json({ orders: await store.listOrdersForUser(user.id) });
});

const orderStatus = wrap(async (req, res) => {
  const user = await auth.requireUser(req);
  const orderId = String(req.params.order_id || '');
  if (!ORDER_ID_RE.test(orderId)) throw new HttpError(400, 'order_id: invalid');
  const order = await store.getOrder(orderId);
  if (!order || String(order.user_id).toLowerCase() !== user.id) throw new HttpError(404, 'order not found');
  res.set('Cache-Control', 'no-store');
  res.json({ order_id: order.id, status: order.status, pass: { id: order.pass_id, title: order.pass_title }, team_id: order.team_id });
});

module.exports = { list, createOrder, myOrders, orderStatus };
