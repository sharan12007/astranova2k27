/* ==================================================================
   All database reads and writes for passes, orders, payments, tickets.
   Amounts come back as strings with 2 decimals ("499.00").
   ================================================================== */
const db = require('../db');
const ids = require('../utils/ids');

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
      `insert into tickets (id, code, order_id, user_id, email, full_name, college, phone, pass_id)
       select $2, $3, o.id, o.user_id, o.email, pt.full_name, pt.college, pt.phone, o.pass_id
         from orders o join participants pt on pt.user_id = o.user_id
        where o.id = $1 and o.status = 'paid'
       on conflict (order_id) do nothing`, [orderId, ids.newTicketId(), ids.newTicketCode()]);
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
         t.pass_id, pt.title as pass_title, t.status, t.checked_in_at, t.created_at,
         coalesce(json_agg(json_build_object('id', e.id, 'title', e.title) order by e.category, e.title)
                  filter (where e.id is not null), '[]') as events
    from tickets t
    join pass_types pt on pt.id = t.pass_id
    left join pass_events pe on pe.pass_id = t.pass_id
    left join events e on e.id = pe.event_id`;

async function getTicketByOrder(orderId) {
  const { rows } = await db.query(`${TICKET_SELECT} where t.order_id = $1 group by t.id, pt.title`, [orderId]);
  return rows[0] || null;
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
  getTicketByOrder, getTicketByCode
};
