/* ==================================================================
   Admin (ADMIN_EMAILS or staff role 'admin'). Events are fixed in the
   database; the admin page manages staff, the lock time and reports.
   GET    /api/admin/overview
   GET    /api/admin/staff
   POST   /api/admin/staff            { email, role, events:[…] }
   DELETE /api/admin/staff/:email
   PUT    /api/admin/settings         { planner_lock_at }   ISO time with offset
   GET    /api/admin/teams            every team, captain contact, planner progress
   GET    /api/admin/export.csv?event_id=   team lists per event (for the desk)
   ================================================================== */
const db = require('../db');
const staffSvc = require('../services/staff.service');
const teams = require('../services/teams.service');
const { HttpError } = require('../utils/errors');

const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);

const overview = wrap(async (req, res) => {
  await staffSvc.requireAdmin(req);
  const q = async sql => (await db.query(sql)).rows[0].n;
  res.set('Cache-Control', 'no-store');
  res.json({
    lock_at: await teams.lockAt(),
    locked: await teams.isLocked(),
    teams: await q('select count(*)::int as n from teams'),
    people: await q(`select count(distinct email)::int as n from team_people where status = 'accepted'`),
    paid_orders: await q(`select count(*)::int as n from orders where status = 'paid'`),
    collected: (await db.query(`select coalesce(sum(amount), 0)::text as v from orders where status = 'paid'`)).rows[0].v,
    gate_day1: await q(`select count(*)::int as n from gate_checkins where day = 'day1'`),
    gate_day2: await q(`select count(*)::int as n from gate_checkins where day = 'day2'`),
    events: (await db.query(
      `select e.id, e.title, count(distinct en.team_id)::int as teams, e.capacity
         from events e left join entries en on en.event_id = e.id
        group by e.id order by e.sort_order`)).rows
  });
});

const listStaff = wrap(async (req, res) => {
  await staffSvc.requireAdmin(req);
  res.json(await staffSvc.listStaff());
});

const saveStaff = wrap(async (req, res) => {
  const { user } = await staffSvc.requireAdmin(req);
  const b = req.body || {};
  const email = String(b.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'email: invalid');
  if (!['admin', 'coordinator', 'volunteer'].includes(b.role)) throw new HttpError(400, 'role: admin, coordinator or volunteer');
  const known = new Set((await db.query('select id from events')).rows.map(r => r.id).concat('gate'));
  const events = [...new Set((Array.isArray(b.events) ? b.events : []).map(String))];
  const bad = events.find(e => !known.has(e));
  if (bad) throw new HttpError(400, `events: unknown "${bad}"`);
  await staffSvc.saveStaff(user.email, email, b.role, events);
  res.json(await staffSvc.listStaff());
});

const deleteStaff = wrap(async (req, res) => {
  const { user } = await staffSvc.requireAdmin(req);
  await staffSvc.deleteStaff(user.email, String(req.params.email || '').toLowerCase());
  res.json(await staffSvc.listStaff());
});

const saveSettings = wrap(async (req, res) => {
  const { user } = await staffSvc.requireAdmin(req);
  const v = String((req.body && req.body.planner_lock_at) || '').trim();
  const d = new Date(v);
  if (!v || isNaN(d)) throw new HttpError(400, 'planner_lock_at: use a time like 2027-01-07T23:59:00+05:30');
  await db.query(
    `insert into app_settings (key, value) values ('planner_lock_at', $1)
     on conflict (key) do update set value = excluded.value`, [d.toISOString()]);
  await staffSvc.audit(user.email, 'settings.lock', { planner_lock_at: d.toISOString() });
  res.json({ lock_at: d });
});

const teamList = wrap(async (req, res) => {
  await staffSvc.requireAdmin(req);
  const { rows } = await db.query(
    `select t.id, t.name, p.full_name as captain, p.phone as captain_phone, p.college,
            (select count(*)::int from team_people x where x.team_id = t.id and x.status = 'accepted') as people,
            (select count(*)::int from team_people x where x.team_id = t.id and x.status = 'invited') as waiting,
            (select string_agg(pt.title, ' + ' order by pt.sort_order) from orders o join pass_types pt on pt.id = o.pass_id
              where o.team_id = t.id and o.status = 'paid') as passes,
            (select count(distinct pe.event_id)::int from orders o join pass_events pe on pe.pass_id = o.pass_id
              where o.team_id = t.id and o.status = 'paid') as events_total,
            (select count(distinct e.event_id)::int from entries e where e.team_id = t.id) as events_planned
       from teams t join participants p on p.user_id = t.captain_user_id
      order by t.created_at`);
  res.set('Cache-Control', 'no-store');
  res.json({ teams: rows });
});

const csvCell = v => {
  const s = v == null ? '' : String(v);
  const safe = /^[=+\-@]/.test(s) ? "'" + s : s; // stop spreadsheet formulas
  return /[",\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
};

const exportCsv = wrap(async (req, res) => {
  await staffSvc.requireAdmin(req);
  const eventId = req.query.event_id ? String(req.query.event_id) : null;
  const { rows } = await db.query(
    `select ev.title as event, t.id as team_id, t.name as team, e.label as entry,
            m.email, p.full_name, p.college, p.phone
       from entries e
       join events ev on ev.id = e.event_id
       join teams t on t.id = e.team_id
       join entry_members m on m.entry_id = e.id
       left join team_people tp on tp.team_id = t.id and tp.email = m.email
       left join participants p on p.user_id = tp.user_id
      where ($1::text is null or e.event_id = $1)
      order by ev.sort_order, t.name, e.label, p.full_name`, [eventId]);
  const head = ['event', 'team_id', 'team', 'entry', 'name', 'college', 'email', 'phone'];
  const lines = [head.join(',')].concat(rows.map(r =>
    [r.event, r.team_id, r.team, r.entry, r.full_name, r.college, r.email, r.phone].map(csvCell).join(',')));
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="astranova-${eventId || 'all-events'}.csv"`);
  res.send('\ufeff' + lines.join('\r\n'));
});

module.exports = { overview, listStaff, saveStaff, deleteStaff, saveSettings, teamList, exportCsv };
