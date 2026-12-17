-- ==================================================================
-- Astranova 2K27: payments, passes and tickets (Railway PostgreSQL)
--
-- The backend runs this file by itself every time it starts, so you
-- normally do NOT need to run it by hand. It is safe to run again:
-- it only creates what is missing and never deletes data.
--
-- To run it by hand: Railway → Postgres → Data → Query → paste → Run.
-- ==================================================================

-- 1. The four pass types. Change prices here or later in the table.
--    amount is in rupees with 2 decimals (1.00 = ₹1).
create table if not exists pass_types (
  id          text primary key,
  title       text not null,
  amount      numeric(10,2) not null check (amount > 0),
  active      boolean not null default true,
  sort_order  int not null default 0
);

-- 2. Every event of the symposium.
create table if not exists events (
  id        text primary key,
  title     text not null,
  category  text not null check (category in ('tech', 'non-tech', 'hackathon'))
);

-- 3. Which events each pass lets you into.
create table if not exists pass_events (
  pass_id   text not null references pass_types (id) on delete cascade,
  event_id  text not null references events (id) on delete cascade,
  primary key (pass_id, event_id)
);

-- 4. One row per signed-in Google user who started a payment.
--    A copy of their profile (name, college, phone) at that time.
create table if not exists participants (
  user_id     uuid primary key,          -- Supabase (Google sign-in) user id
  email       text not null,
  full_name   text not null,
  college     text not null,
  phone       text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists participants_email_idx on participants (lower(email));

-- 5. One order = one person buying one pass.
create table if not exists orders (
  id             text primary key,        -- e.g. AN27-7KQ2M9XW4P
  user_id        uuid not null references participants (user_id),
  email          text not null,
  pass_id        text not null references pass_types (id),
  amount         numeric(10,2) not null,  -- taken from pass_types, never from the browser
  status         text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  txnid          text,                    -- latest PayU transaction id for this order
  payu_mihpayid  text,                    -- PayU's own payment id
  payment_mode   text,
  paid_at        timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists orders_user_idx on orders (user_id);
create index if not exists orders_status_idx on orders (status);

-- 6. Every try to pay. A retry after a failure gets a NEW txnid.
create table if not exists payment_attempts (
  txnid            text primary key,
  order_id         text not null references orders (id),
  amount           numeric(10,2) not null,
  status           text not null default 'initiated' check (status in ('initiated', 'success', 'failure', 'pending')),
  mihpayid         text,
  mode             text,
  unmapped_status  text,
  error_message    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists payment_attempts_order_idx on payment_attempts (order_id);

-- 7. Tickets: one for the captain (who paid) and one for each team member
--    who accepted. The QR code holds only `code`.
create table if not exists tickets (
  id             text primary key,         -- e.g. AN27T-4M8QZ2KD (printed on the ticket)
  code           text not null unique,     -- long random secret inside the QR
  order_id       text not null references orders (id),
  user_id        uuid not null,
  email          text not null,
  full_name      text not null,
  college        text not null,
  phone          text not null,
  pass_id        text not null references pass_types (id),
  status         text not null default 'valid' check (status in ('valid', 'cancelled')),
  checked_in_at  timestamptz,              -- for the scanner, later
  checked_in_by  text,
  created_at     timestamptz not null default now()
);
create index if not exists tickets_email_idx on tickets (lower(email));
create index if not exists tickets_pass_idx on tickets (pass_id);

-- Teams (added later): one ticket per person per order, with a role.
alter table tickets add column if not exists role text not null default 'captain' check (role in ('captain', 'member'));
alter table tickets drop constraint if exists tickets_order_id_key;
create unique index if not exists tickets_order_email_key on tickets (order_id, email);
create index if not exists tickets_user_idx on tickets (user_id);

-- 7b. Team requests. The captain (who paid the order) invites up to 3 people
--     by their Google email. They accept in the app after signing in.
create table if not exists team_members (
  order_id      text not null references orders (id),
  email         text not null,             -- lower-case Google email that was invited
  user_id       uuid,                      -- set when they accept
  status        text not null default 'invited' check (status in ('invited', 'accepted', 'declined', 'removed')),
  invited_at    timestamptz not null default now(),
  responded_at  timestamptz,
  primary key (order_id, email)
);
create index if not exists team_members_email_idx on team_members (email);

-- 8. Who may enter which event (for the CTF site and other checks later).
--    Example: select 1 from event_access where email = lower('a@gmail.com') and event_id = 'capture-the-flag';
create or replace view event_access as
select lower(t.email) as email,
       t.full_name,
       t.college,
       t.pass_id,
       pe.event_id,
       t.id as ticket_id
from tickets t
join pass_events pe on pe.pass_id = t.pass_id
where t.status = 'valid';

-- ------------------------------------------------------------------
-- Starting data. Added only once; your later edits are kept.
-- ------------------------------------------------------------------
insert into pass_types (id, title, amount, sort_order) values
  ('tech',      'TECH PASS',      1.00, 1),
  ('non-tech',  'NON-TECH PASS',  1.00, 2),
  ('hackathon', 'HACKATHON PASS', 1.00, 3),
  ('flagship',  'FLAGSHIP PASS',  1.00, 4)
on conflict (id) do nothing;

insert into events (id, title, category) values
  ('paper-presentation',      'PAPER PRESENTATION',      'tech'),
  ('competitive-programming', 'COMPETITIVE PROGRAMMING', 'tech'),
  ('craziest-website-wins',   'CRAZIEST WEBSITE WINS',   'tech'),
  ('imposter-the-code',       'IMPOSTER: THE CODE',      'tech'),
  ('syntax-speedway',         'SYNTAX SPEEDWAY',         'tech'),
  ('bomb-diffuse',            'BOMB DIFFUSE',            'tech'),
  ('workshop',                'WORKSHOP',                'tech'),
  ('capture-the-flag',        'CAPTURE THE FLAG',        'tech'),
  ('comic-codex',             'COMIC CODEX',             'tech'),
  ('predators-pursuit',       'PREDATOR''S PURSUIT',     'non-tech'),
  ('rubber-band-mission',     'THE RUBBER BAND MISSION', 'non-tech'),
  ('brain-glitch',            'BRAIN GLITCH',            'non-tech'),
  ('escape-room',             'ESCAPE ROOM',             'non-tech'),
  ('treasure-hunt',           'TREASURE HUNT',           'non-tech'),
  ('free-fire',               'FREE FIRE · ROOM MATCH',  'non-tech'),
  ('bgmi',                    'BGMI · ROOM MATCH',       'non-tech'),
  ('carrom-challenge',        'CARROM CHALLENGE',        'non-tech'),
  ('guess-the-object',        'GUESS THE OBJECT',        'non-tech'),
  ('turf-football',           'TURF FOOTBALL',           'non-tech'),
  ('hackathon',               'HACKATHON',               'hackathon')
on conflict (id) do nothing;

-- Each pass gets its starting list only if it has no events yet.
insert into pass_events (pass_id, event_id)
select 'tech', id from events where category = 'tech'
  and not exists (select 1 from pass_events where pass_id = 'tech')
on conflict do nothing;

insert into pass_events (pass_id, event_id)
select 'non-tech', id from events where category = 'non-tech'
  and not exists (select 1 from pass_events where pass_id = 'non-tech')
on conflict do nothing;

insert into pass_events (pass_id, event_id)
select 'hackathon', id from events where category = 'hackathon'
  and not exists (select 1 from pass_events where pass_id = 'hackathon')
on conflict do nothing;

-- FLAGSHIP starts as "every event". Change it in pass_events if your plan differs.
insert into pass_events (pass_id, event_id)
select 'flagship', id from events
  where not exists (select 1 from pass_events where pass_id = 'flagship')
on conflict do nothing;
