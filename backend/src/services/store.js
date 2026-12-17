/* ==================================================================
   All database reads and writes for passes, orders, payments, tickets.
   Amounts come back as strings with 2 decimals ("499.00").
   ================================================================== */
const db = require('../db');
const ids = require('../utils/ids');
const { HttpError } = require('../utils/errors');

const TEAM_MAX = 4; // captain + 3

/* ---------------- passes ---------------- */
async function listPasses() {
  const { rows } = await db.query(`
    select p.id, p.title, p.amount::text as amount,
           coalesce(json_agg(json_build_object('id', e.id, 'title', e.title, 'category', e.category)
                    order by e.category, e.title) filter (where e.id is not null), '[]') as events
      from pass_types p
      left join pass_events pe on pe.pass_id = p.id
      left join events e on e.id = pe.event_id
     where p.active
     group by p.id
     order by p.sort_order, p.id`);
  return rows;
}

async function findPass(id) {
  const { rows } = await db.query(
    'select id, title, amount::text as amount from pass_types where id = $1 and active', [id]);
  return rows[0] || null;
}

/* ---------------- participants ---------------- */
async function upsertParticipant(user, profile) {
  await db.query(`
    insert into participants (user_id, email, full_name, college, phone)
    values ($1, $2, $3, $4, $5)
    on conflict (user_id) do update
       set email = excluded.email, full_name = excluded.full_name,
           college = excluded.college, phone = excluded.phone, updated_at = now()`,
    [user.id, user.email, profile.full_name, profile.college, profile.phone]);
}

async function getParticipant(userId) {
  const { rows } = await db.query(
    'select user_id, email, full_name, college, phone from participants where user_id = $1', [userId]);
  return rows[0] || null;
}

/* ---------------- orders ---------------- */
const ORDER_COLS = `o.id, o.user_id, o.email, o.pass_id, p.title as pass_title, o.amount::text as amount,
                    o.status, o.txnid, o.payu_mihpayid, o.payment_mode, o.paid_at, o.created_at`;

async function getOrder(id) {
  const { rows } = await db.query(
    `select ${ORDER_COLS} from orders o join pass_types p on p.id = o.pass_id where o.id = $1`, [id]);
  return rows[0] || null;
}

async function hasPaidPass(userId, passId) {
  const { rows } = await db.query(
    `select 1 from orders where user_id = $1 and pass_id = $2 and status = 'paid' limit 1`, [userId, passId]);
  return rows.length > 0;
}

// An unpaid order for the same pass and price can be paid again (with a new txnid).
async function findReusableOrder(userId, pass) {
  const { rows } = await db.query(
    `select ${ORDER_COLS} from orders o join pass_types p on p.id = o.pass_id
      where o.user_id = $1 and o.pass_id = $2 and o.status in ('pending', 'failed') and o.amount = $3::numeric
      order by o.created_at desc limit 1`, [userId, pass.id, pass.amount]);
  return rows[0] || null;
}

async function createOrder(user, pass) {
  const id = ids.newOrderId();
  await db.query(
    `insert into orders (id, user_id, email, pass_id, amount, status) values ($1, $2, $3, $4, $5::numeric, 'pending')`,
    [id, user.id, user.email, pass.id, pass.amount]);
  return getOrder(id);
}

async function listOrdersForUser(userId) {
  const { rows } = await db.query(
    `select o.id, o.pass_id, p.title as pass_title, o.amount::text as amount, o.status,
            o.created_at, o.paid_at, t.id as ticket_id
       from orders o
       join pass_types p on p.id = o.pass_id
       left join tickets t on t.order_id = o.id
      where o.user_id = $1
      order by o.created_at desc
      limit 50`, [userId]);
  return rows;
}

/* ---------------- payment attempts ---------------- */
async function recordAttempt(orderId, txnid, amount) {
  await db.tx(async c => {
    await c.query(
      `insert into payment_attempts (txnid, order_id, amount) values ($1, $2, $3::numeric)`, [txnid, orderId, amount]);
    await c.query(
      `update orders set txnid = $2,
              status = case when status = 'paid' then status else 'pending' end,
              updated_at = now()
        where id = $1`, [orderId, txnid]);
  });
}

async function findAttempt(txnid) {
  const { rows } = await db.query(
    `select txnid, order_id, amount::text as amount, status from payment_attempts where txnid = $1`, [txnid]);
  return rows[0] || null;
}

// Marks the order paid (never twice) and issues its ticket (never twice).
async function markPaid(orderId, txnid, info = {}) {
  return db.tx(async c => {
    await c.query(
      `update payment_attempts set status = 'success', mihpayid = $2, mode = $3, unmapped_status = $4, updated_at = now()
        where txnid = $1`, [txnid, info.mihpayid || null, info.mode || null, info.unmappedstatus || null]);
    const upd = await c.query(
      `update orders set status = 'paid', paid_at = coalesce(paid_at, now()), txnid = $2,
              payu_mihpayid = $3, payment_mode = $4, updated_at = now()
        where id = $1 and status <> 'paid'
        returning id`, [orderId, txnid, info.mihpayid || null, info.mode || null]);
    await c.query(
      `insert into tickets (id, code, order_id, user_id, email, full_name, college, phone, pass_id, role)
       select $2::text, $3::text, o.id, o.user_id, o.email, pt.full_name, pt.college, pt.phone, o.pass_id, 'captain'
         from orders o join participants pt on pt.user_id = o.user_id
        where o.id = $1 and o.status = 'paid'
       on conflict (order_id, email) do nothing`, [orderId, ids.newTicketId(), ids.newTicketCode()]);
    return { newlyPaid: upd.rowCount > 0 };
  });
}

// A failed attempt marks the order failed only if it is still the latest attempt and not paid.
async function markFailed(orderId, txnid, info = {}) {
  await db.tx(async c => {
    await c.query(
      `update payment_attempts set status = 'failure', mihpayid = $2, mode = $3, unmapped_status = $4,
              error_message = left($5::text, 200), updated_at = now()
        where txnid = $1 and status <> 'success'`,
      [txnid, info.mihpayid || null, info.mode || null, info.unmappedstatus || null, info.error || null]);
    await c.query(
      `update orders set status = 'failed', updated_at = now()
        where id = $1 and status = 'pending' and txnid = $2`, [orderId, txnid]);
  });
}

/* ---------------- tickets ---------------- */
const TICKET_SELECT = `
  select t.id, t.code, t.order_id, t.user_id, t.email, t.full_name, t.college, t.phone,
         t.pass_id, pt.title as pass_title, t.role, t.status, t.checked_in_at, t.created_at,
         coalesce(json_agg(json_build_object('id', e.id, 'title', e.title) order by e.category, e.title)
                  filter (where e.id is not null), '[]') as events
    from tickets t
    join pass_types pt on pt.id = t.pass_id
    left join pass_events pe on pe.pass_id = t.pass_id
    left join events e on e.id = pe.event_id`;

// The caller's own ticket for this order (captain or team member).
async function getTicketForUser(orderId, userId) {
  const { rows } = await db.query(
    `${TICKET_SELECT} where t.order_id = $1 and t.user_id = $2 group by t.id, pt.title`, [orderId, userId]);
  return rows[0] || null;
}

async function listMyTickets(userId) {
  const { rows } = await db.query(
    `select t.id as ticket_id, t.order_id, t.pass_id, pt.title as pass_title, t.role, t.status, t.created_at
       from tickets t join pass_types pt on pt.id = t.pass_id
      where t.user_id = $1 and t.status = 'valid'
      order by t.created_at desc`, [userId]);
  return rows;
}

// Does this Google email already hold a valid ticket for this pass (own or via a team)?
async function holdsPass(email, passId, client) {
  const run = client || { query: (t, p) => db.query(t, p) };
  const { rows } = await run.query(
    `select 1 from tickets where email = $1 and pass_id = $2 and status = 'valid' limit 1`, [email, passId]);
  return rows.length > 0;
}

/* ---------------- teams ---------------- */
async function getTeam(orderId) {
  const { rows } = await db.query(
    `select o.id as order_id, o.user_id, o.email, o.status, o.pass_id, pt.title as pass_title,
            p.full_name, p.college
       from orders o
       join pass_types pt on pt.id = o.pass_id
       join participants p on p.user_id = o.user_id
      where o.id = $1`, [orderId]);
  if (!rows[0]) return null;
  const members = await db.query(
    `select m.email, m.status, m.invited_at, m.responded_at, p.full_name, p.college
       from team_members m left join participants p on p.user_id = m.user_id
      where m.order_id = $1 and m.status in ('invited', 'accepted')
      order by m.invited_at`, [orderId]);
  return { ...rows[0], members: members.rows };
}

// Locks the paid order so two requests cannot overfill the team.
// is_captain is decided by the database (uuid comparison), like the ticket lookup.
async function lockPaidOrder(c, orderId, userId) {
  const { rows } = await c.query(
    `select id, user_id, email, pass_id, status,
            (user_id = $2::uuid) as is_captain
       from orders where id = $1 for update`, [orderId, userId || null]);
  const o = rows[0];
  if (!o) throw new HttpError(404, 'team not found');
  if (o.status !== 'paid') throw new HttpError(409, 'the captain has not paid for this pass yet');
  return o;
}

async function activeMemberCount(c, orderId) {
  const { rows } = await c.query(
    `select count(*)::int as n from team_members where order_id = $1 and status in ('invited', 'accepted')`, [orderId]);
  return rows[0].n;
}

async function inviteMember(orderId, captainId, email) {
  return db.tx(async c => {
    const o = await lockPaidOrder(c, orderId, captainId);
    if (!o.is_captain) {
      console.warn('[teams] captain check failed', { order_id: orderId });
      throw new HttpError(403, 'only the team captain can send requests');
    }
    if (email === String(o.email).toLowerCase()) throw new HttpError(400, 'you are already the captain of this team');
    const existing = await c.query(
      `select status from team_members where order_id = $1 and email = $2`, [orderId, email]);
    const st = existing.rows[0] && existing.rows[0].status;
    if (st === 'invited') throw new HttpError(409, 'a request is already waiting for this email');
    if (st === 'accepted') throw new HttpError(409, 'this person is already in your team');
    if (1 + (await activeMemberCount(c, orderId)) >= TEAM_MAX) throw new HttpError(409, `the team is full (${TEAM_MAX} including the captain)`);
    if (await holdsPass(email, o.pass_id, c)) throw new HttpError(409, 'this person already has this pass');
    await c.query(
      `insert into team_members (order_id, email, status) values ($1, $2, 'invited')
       on conflict (order_id, email) do update
          set status = 'invited', user_id = null, invited_at = now(), responded_at = null`, [orderId, email]);
  });
}

async function listInvites(email) {
  const { rows } = await db.query(
    `select m.order_id, pt.id as pass_id, pt.title as pass_title, p.full_name as captain_name,
            p.college as captain_college, m.invited_at
       from team_members m
       join orders o on o.id = m.order_id
       join pass_types pt on pt.id = o.pass_id
       join participants p on p.user_id = o.user_id
      where m.email = $1 and m.status = 'invited' and o.status = 'paid'
      order by m.invited_at desc`, [email]);
  return rows;
}

// The invited person accepts: they join the team and get their own ticket.
async function acceptInvite(orderId, user) {
  return db.tx(async c => {
    const o = await lockPaidOrder(c, orderId);
    const m = await c.query(
      `select status from team_members where order_id = $1 and email = $2`, [orderId, user.email]);
    if (!m.rows[0] || m.rows[0].status !== 'invited') throw new HttpError(404, 'no waiting request for your account');
    if (await holdsPass(user.email, o.pass_id, c)) throw new HttpError(409, 'you already have this pass');
    const accepted = await c.query(
      `select count(*)::int as n from team_members where order_id = $1 and status = 'accepted'`, [orderId]);
    if (1 + accepted.rows[0].n >= TEAM_MAX) throw new HttpError(409, 'this team is already full');
    await c.query(
      `update team_members set status = 'accepted', user_id = $3, responded_at = now()
        where order_id = $1 and email = $2`, [orderId, user.email, user.id]);
    const t = await c.query(
      `insert into tickets (id, code, order_id, user_id, email, full_name, college, phone, pass_id, role)
       select $2::text, $3::text, $1::text, p.user_id, $5::text, p.full_name, p.college, p.phone, $6::text, 'member'
         from participants p where p.user_id = $4
       on conflict (order_id, email) do update
          set status = 'valid', code = excluded.code, user_id = excluded.user_id, full_name = excluded.full_name,
              college = excluded.college, phone = excluded.phone, role = 'member', checked_in_at = null
       returning id`,
      [orderId, ids.newTicketId(), ids.newTicketCode(), user.id, user.email, o.pass_id]);
    if (!t.rows[0]) throw new HttpError(400, 'please complete your profile first');
  });
}

async function declineInvite(orderId, email) {
  const r = await db.query(
    `update team_members set status = 'declined', responded_at = now()
      where order_id = $1 and email = $2 and status = 'invited'`, [orderId, email]);
  if (!r.rowCount) throw new HttpError(404, 'no waiting request for your account');
}

// Captain removes a waiting request or a member. The member's QR stops working.
async function removeMember(orderId, captainId, email) {
  return db.tx(async c => {
    const o = await lockPaidOrder(c, orderId, captainId);
    if (!o.is_captain) throw new HttpError(403, 'only the team captain can remove members');
    const r = await c.query(
      `update team_members set status = 'removed', responded_at = now()
        where order_id = $1 and email = $2 and status in ('invited', 'accepted')`, [orderId, email]);
    if (!r.rowCount) throw new HttpError(404, 'this email is not in your team');
    await c.query(
      `update tickets set status = 'cancelled' where order_id = $1 and email = $2 and role = 'member'`, [orderId, email]);
  });
}

async function getTicketByCode(code) {
  const { rows } = await db.query(`${TICKET_SELECT} where t.code = $1 group by t.id, pt.title`, [code]);
  return rows[0] || null;
}

module.exports = {
  listPasses, findPass,
  upsertParticipant, getParticipant,
  getOrder, hasPaidPass, findReusableOrder, createOrder, listOrdersForUser,
  recordAttempt, findAttempt, markPaid, markFailed,
  getTicketForUser, getTicketByCode, listMyTickets, holdsPass,
  getTeam, inviteMember, listInvites, acceptInvite, declineInvite, removeMember,
  TEAM_MAX
};
