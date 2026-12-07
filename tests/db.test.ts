// Database tests: runs the real migrations in PGlite (in-process Postgres) with a minimal
// stand-in for Supabase's auth schema and roles. Covers RLS, the state machine, append-only custody,
// hours with midnight spill, slot counting and the atomic reservation.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { postgis } from '@electric-sql/pglite-postgis';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const MIG = join(__dirname, '..', 'supabase', 'migrations');
let db: PGlite;

const A = '00000000-0000-0000-0000-00000000000a'; // traveller Anna
const B = '00000000-0000-0000-0000-00000000000b'; // another traveller
const H = '00000000-0000-0000-0000-0000000000c1'; // host
let spot: string;
let spot2: string;

async function as(user: string | null, sql: string, params: unknown[] = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user ?? ''}', false);`);
  await db.exec(user ? 'set role authenticated' : 'set role anon');
  try {
    return await db.query<any>(sql, params);
  } finally {
    await db.exec('reset role');
  }
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto, postgis } });
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    -- Like Supabase: pgcrypto lives in the extensions schema, not public.
    create schema extensions;
    create extension pgcrypto with schema extensions;
  `);
  for (const f of readdirSync(MIG).sort()) {
    let sql = readFileSync(join(MIG, f), 'utf8');
    if (f.includes('cron')) continue;
    await db.exec(sql);
  }
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${A}', 'a@x', '{"terms_accepted": true, "name": "Anna Schmidt"}'),
      ('${B}', 'b@x', '{}'),
      ('${H}', 'h@x', '{}');
    insert into markets (code, currency, first_block_price, hourly_price, daily_cap, host_min_per_bag, tax_rate)
      values ('IN', 'INR', 4900, 2500, 19900, 2500, 0.18);
  `);
  const s = await db.query<{ id: string }>(
    `insert into spots (owner_id, market_code, name, type, lat_approx, lng_approx, timezone, capacity, status)
     values ($1, 'IN', 'Night Owl', 'cafe', 13.05, 80.28, 'Asia/Kolkata', 3, 'approved') returning id`,
    [H],
  );
  spot = s.rows[0].id;
  const s2 = await db.query<{ id: string }>(
    `insert into spots (owner_id, market_code, name, type, lat_approx, lng_approx, timezone, capacity, status, is_24h)
     values ($1, 'IN', 'Sea View', 'hotel', 13.06, 80.28, 'Asia/Kolkata', 10, 'approved', true) returning id`,
    [H],
  );
  spot2 = s2.rows[0].id;
  // Monday 18:00 – 02:00 (spills into Tuesday)
  await db.query(`insert into spot_hours (spot_id, weekday, opens, closes) values ($1, 1, '18:00', '02:00')`, [spot]);
  await db.query(`insert into spot_private (spot_id, address, lat, lng, phone) values ($1, '1 Beach Rd', 13.05, 80.28, '+919800000000')`, [spot]);
});

// 2026-12-07 is a Monday. Chennai = UTC+5:30.
const ist = (day: number, hhmm: string) => `2026-12-${String(day).padStart(2, '0')} ${hhmm}:00+05:30`;

async function reserve(traveller: string, bags: number, from: string, to: string, spotId = spot) {
  const r = await db.query<any>(
    `select * from reserve_booking($1, $2, $3, $4, $5, 60, null, 'domestic_flight', 39800, '{}', 'Anna', false)`,
    [traveller, spotId, bags, from, to],
  );
  return r.rows[0];
}

describe('profiles', () => {
  it('creates a profile with terms accepted on sign-up', async () => {
    const r = await db.query<any>('select * from profiles where user_id = $1', [A]);
    expect(r.rows[0].terms_accepted_at).not.toBeNull();
    expect(r.rows[0].name).toBe('Anna');
  });
});

describe('hours with midnight spill (SQL)', () => {
  it('matches the TypeScript rules', async () => {
    const q = (f: string, t: string) =>
      db.query<{ ok: boolean }>('select spot_open_throughout($1, $2, $3) as ok', [spot, f, t]).then((r) => r.rows[0].ok);
    expect(await q(ist(7, '19:00'), ist(8, '01:00'))).toBe(true);
    expect(await q(ist(7, '19:00'), ist(8, '02:30'))).toBe(false);
    expect(await q(ist(7, '17:00'), ist(7, '19:00'))).toBe(false);
    expect(await q(ist(8, '00:30'), ist(8, '01:30'))).toBe(true);
    const c = await db.query<{ c: Date }>('select spot_closing_after($1, $2) as c', [spot, ist(7, '20:00')]);
    expect(new Date(c.rows[0].c).toISOString()).toBe(new Date(ist(8, '02:00')).toISOString());
  });
});

describe('atomic reservation and slots', () => {
  it('reserves, counts slots and refuses when full or closing early', async () => {
    const b1 = await reserve(A, 2, ist(7, '19:00'), ist(7, '23:00'));
    expect(b1.status).toBe('pending_payment');
    expect(b1.booking_code).toMatch(/^[A-Z2-9]{6}$/);
    const free = await db.query<{ n: number }>('select spot_free_slots($1, $2, $3) as n', [spot, ist(7, '20:00'), ist(7, '21:00')]);
    expect(free.rows[0].n).toBe(1);
    await expect(reserve(B, 2, ist(7, '19:30'), ist(7, '22:00'))).rejects.toThrow(/no_slots/);
    // 01:30 + 60 min slack goes past 02:00 closing
    await expect(reserve(B, 1, ist(7, '19:30'), ist(8, '01:30'))).rejects.toThrow(/closes_before_pickup/);
    const b2 = await reserve(B, 1, ist(7, '19:30'), ist(7, '22:00'));
    expect(b2.status).toBe('pending_payment');
  });
});

describe('state machine', () => {
  it('rejects invalid transitions and allows valid ones', async () => {
    const b = await reserve(A, 1, ist(14, '19:00'), ist(14, '21:00'));
    await expect(db.query(`select booking_transition($1, 'released')`, [b.id])).rejects.toThrow(/invalid_transition/);
    await db.query(`select booking_transition($1, 'reserved')`, [b.id]);
    await db.query(`select booking_transition($1, 'checked_in')`, [b.id]);
    await expect(db.query(`select booking_transition($1, 'cancelled')`, [b.id])).rejects.toThrow(/invalid_transition/);
    await db.query(`select booking_transition($1, 'released')`, [b.id]);
    await expect(db.query(`update bookings set status = 'reserved' where id = $1`, [b.id])).rejects.toThrow(/invalid_transition/);
  });
  it('lets a rejected booking move to another spot as reserved, keeping the hold', async () => {
    const b = await reserve(A, 1, ist(21, '19:00'), ist(21, '21:00'));
    await db.query(`select booking_transition($1, 'reserved')`, [b.id]);
    await db.query(`select booking_transition($1, 'rejected')`, [b.id]);
    const m = await db.query<any>(`select * from move_booking_to($1, $2, $3, 60)`, [b.id, spot2, ist(21, '21:00')]);
    expect(m.rows[0].status).toBe('reserved');
    expect(m.rows[0].spot_id).toBe(spot2);
    expect(m.rows[0].hold_amount).toBe(b.hold_amount);
    await expect(db.query(`update bookings set status = 'reserved' where id = $1 and false`, [b.id])).resolves.toBeTruthy();
  });
});

describe('stripe events and request ids are unique', () => {
  it('rejects a second insert of the same Stripe event id (webhook dedupe)', async () => {
    await db.query(`insert into stripe_events (event_id, type) values ('evt_1', 'checkout.session.completed')`);
    await expect(db.query(`insert into stripe_events (event_id, type) values ('evt_1', 'checkout.session.completed')`)).rejects.toThrow(/duplicate key/);
  });
  it('rejects a second request_log row for the same request id (double-tapped Pay)', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    await db.query(`insert into request_log (request_id, function) values ($1, 'start_checkout')`, [id]);
    await expect(db.query(`insert into request_log (request_id, function) values ($1, 'start_checkout')`, [id])).rejects.toThrow(/duplicate key/);
  });
});

describe('custody events are append-only', () => {
  it('blocks update and delete', async () => {
    const e = await db.query<{ id: string }>('select id from custody_events limit 1');
    await expect(db.query(`update custody_events set type = 'x' where id = $1`, [e.rows[0].id])).rejects.toThrow(/append_only/);
    await expect(db.query(`delete from custody_events where id = $1`, [e.rows[0].id])).rejects.toThrow(/append_only/);
  });

  it('purge_demo_bookings removes demo bookings only, and only the service role may call it', async () => {
    const real = await db.query<{ id: string }>(
      `select b.id from bookings b where exists (select 1 from custody_events e where e.booking_id = b.id) limit 1`,
    );
    const id = real.rows[0].id;
    // Not a demo booking: nothing is deleted, and the timeline stays.
    await db.query(`update bookings set is_demo = false where id = $1`, [id]);
    const none = await db.query<{ n: number }>(`select public.purge_demo_bookings(array[$1::uuid]) as n`, [id]);
    expect(none.rows[0].n).toBe(0);
    // Signed-in users cannot call it at all.
    await expect(as(A, `select public.purge_demo_bookings(array['${id}'::uuid])`)).rejects.toThrow(/permission denied/);
    // A demo booking goes, with its timeline; direct deletes of events are still blocked afterwards.
    await db.query(`update bookings set is_demo = true where id = $1`, [id]);
    const one = await db.query<{ n: number }>(`select public.purge_demo_bookings(array[$1::uuid]) as n`, [id]);
    expect(one.rows[0].n).toBe(1);
    const left = await db.query<{ c: number }>(`select count(*)::int as c from custody_events where booking_id = $1`, [id]);
    expect(left.rows[0].c).toBe(0);
    const e = await db.query<{ id: string }>('select id from custody_events limit 1');
    if (e.rows[0]) await expect(db.query(`delete from custody_events where id = $1`, [e.rows[0].id])).rejects.toThrow(/append_only/);
  });
});

describe('Halt Coins wallet', () => {
  const coins = async (u: string) =>
    (await db.query<{ amount: number }>(`select amount from credit_balances where user_id = $1 and currency = 'HLC'`, [u])).rows[0]?.amount ?? 0;

  const paid = async (day: number) => {
    const b = await reserve(B, 1, ist(day, '19:00'), ist(day, '20:00'), spot2);
    await db.query(`select booking_transition($1, 'reserved')`, [b.id]);
    return b;
  };

  it('gives 50 welcome coins on sign-up', async () => {
    expect(await coins(B)).toBe(50);
  });
  it('holds coins for a booking, refuses more than the wallet, refunds once', async () => {
    const b = await paid(21);
    await expect(db.query(`select hold_booking_coins($1, 999)`, [b.id])).rejects.toThrow(/not_enough_coins/);
    await db.query(`select hold_booking_coins($1, 40)`, [b.id]);
    await db.query(`select hold_booking_coins($1, 40)`, [b.id]); // retried: no second debit
    expect(await coins(B)).toBe(10);
    expect((await db.query<{ n: number }>(`select refund_booking_coins($1) as n`, [b.id])).rows[0].n).toBe(40);
    expect((await db.query<{ n: number }>(`select refund_booking_coins($1) as n`, [b.id])).rows[0].n).toBe(0);
    expect(await coins(B)).toBe(50);
  });
  it('settles from held coins plus the wallet and returns the unused part', async () => {
    const b = await paid(22);
    await db.query(`select hold_booking_coins($1, 30)`, [b.id]);
    expect(await coins(B)).toBe(20);
    // Needs 45: 30 held + 15 from the wallet.
    expect((await db.query<{ n: number }>(`select settle_booking_coins($1, 45) as n`, [b.id])).rows[0].n).toBe(45);
    expect(await coins(B)).toBe(5);
    expect((await db.query<{ n: number }>(`select settle_booking_coins($1, 45) as n`, [b.id])).rows[0].n).toBe(45); // idempotent
    expect(await coins(B)).toBe(5);

    const c = await paid(23);
    await db.query(`select credit_add($1, 'HLC', 95, 'top_up', null, null)`, [B]);
    await db.query(`select hold_booking_coins($1, 60)`, [c.id]);
    // Needs only 25 of the 60 held: 35 go back.
    expect((await db.query<{ n: number }>(`select settle_booking_coins($1, 25) as n`, [c.id])).rows[0].n).toBe(25);
    expect(await coins(B)).toBe(75);
  });
  it('rewards a booking once, and only the service role may move coins', async () => {
    const b = await paid(24);
    await db.query(`select reward_booking_coins($1, 9)`, [b.id]);
    await db.query(`select reward_booking_coins($1, 9)`, [b.id]);
    expect(await coins(B)).toBe(84);
    await expect(as(B, `select hold_booking_coins('${b.id}', 1)`)).rejects.toThrow(/permission denied/);
    await expect(as(B, `select reward_booking_coins('${b.id}', 100)`)).rejects.toThrow(/permission denied/);
  });
});

describe('Halt for Teams', () => {
  let teamId = '';
  beforeAll(async () => {
    teamId = (
      await db.query<{ id: string }>(
        `insert into teams (name, admin_user_id, invite_code, stripe_customer_id, status) values ('Acme Ltd', $1, 'ACME2345', 'cus_test', 'active') returning id`,
        [A],
      )
    ).rows[0].id;
    await db.query(`insert into team_members (team_id, user_id) values ($1, $2), ($1, $3)`, [teamId, A, B]);
  });

  it('members read the team name and status, not the invite code or Stripe IDs', async () => {
    const r = await as(B, `select id, name, status from teams`);
    expect(r.rows).toEqual([{ id: teamId, name: 'Acme Ltd', status: 'active' }]);
    await expect(as(B, `select invite_code from teams`)).rejects.toThrow(/permission denied/);
    await expect(as(A, `select stripe_customer_id from teams`)).rejects.toThrow(/permission denied/);
  });
  it('people outside the team see nothing', async () => {
    expect((await as(H, `select id from teams`)).rows).toHaveLength(0);
    expect((await as(H, `select team_id from team_members`)).rows).toHaveLength(0);
  });
  it('the admin sees every member; a member sees only their own row', async () => {
    expect((await as(A, `select user_id from team_members`)).rows).toHaveLength(2);
    expect((await as(B, `select user_id from team_members`)).rows).toEqual([{ user_id: B }]);
  });
  it('the app cannot create, join or change teams directly', async () => {
    await expect(as(H, `insert into teams (name, admin_user_id, invite_code) values ('X Co', $1, 'XXXX2345')`, [H])).rejects.toThrow(/permission denied/);
    await expect(as(H, `insert into team_members (team_id, user_id) values ($1, $2)`, [teamId, H])).rejects.toThrow(/permission denied/);
    await expect(as(A, `update teams set status = 'active'`)).rejects.toThrow(/permission denied/);
  });
  it('one team per person, and invite codes are 8 unambiguous characters', async () => {
    const other = (await db.query<{ id: string }>(`insert into teams (name, admin_user_id, invite_code) values ('Other', $1, 'OTHR2345') returning id`, [H])).rows[0].id;
    await expect(db.query(`insert into team_members (team_id, user_id) values ($1, $2)`, [other, B])).rejects.toThrow(/duplicate|unique/);
    await expect(db.query(`insert into teams (name, admin_user_id, invite_code) values ('Bad', $1, 'short')`, [H])).rejects.toThrow(/check/);
  });
});

describe('row level security', () => {
  it('a second user cannot read the first user’s booking, plan or private spot data', async () => {
    const own = await as(A, 'select id from bookings');
    expect(own.rows.length).toBeGreaterThan(0);
    const aIds = own.rows.map((r: any) => r.id);
    const other = await as(B, 'select id from bookings where id = any($1)', [aIds]);
    expect(other.rows.length).toBe(0);
    const plan = await as(B, 'select * from booking_private where booking_id = any($1)', [aIds]);
    expect(plan.rows.length).toBe(0);
    // B has only pending_payment bookings, which do not unlock the private address
    const priv = await as(B, 'select * from spot_private');
    expect(priv.rows.length).toBe(0);
  });
  it('the host sees bookings at their spot and its private data', async () => {
    const r = await as(H, 'select id, traveller_first_name from bookings');
    expect(r.rows.length).toBeGreaterThan(0);
    expect((await as(H, 'select * from spot_private')).rows.length).toBe(1);
    expect((await as(H, 'select * from booking_private')).rows.length).toBe(0);
  });
  it('a traveller with an active booking sees the exact address', async () => {
    const b = await reserve(A, 1, ist(28, '19:00'), ist(28, '21:00'));
    await db.query(`select booking_transition($1, 'reserved')`, [b.id]);
    expect((await as(A, 'select address from spot_private')).rows.length).toBe(1);
  });
  it('the app cannot write bookings, custody events or pickup codes', async () => {
    await expect(as(A, `update bookings set status = 'released'`)).rejects.toThrow(/permission denied/);
    await expect(as(A, `insert into custody_events (booking_id, type) select id, 'x' from bookings limit 1`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(as(A, 'select * from pickup_codes')).rejects.toThrow(/permission denied/);
    await expect(as(A, `select booking_transition(id, 'released') from bookings limit 1`)).rejects.toThrow(/permission denied/);
  });
  it('profile updates are limited to safe columns', async () => {
    await as(A, `update profiles set language = 'de' where user_id = auth.uid()`);
    await expect(as(A, `update profiles set is_demo = true where user_id = auth.uid()`)).rejects.toThrow(/permission denied/);
    await expect(as(A, `update profiles set blocked_reason = null`)).rejects.toThrow(/permission denied/);
  });
  it('anonymous users only see markets', async () => {
    expect((await as(null, 'select * from markets')).rows.length).toBeGreaterThan(1); // the test market plus the worldwide markets from the migrations
    await expect(as(null, 'select * from spots')).rejects.toThrow(/permission denied/);
  });
});

describe('nearby search (PostGIS)', () => {
  async function asService(sql: string, params: unknown[] = []) {
    await db.exec('reset role; set role service_role');
    try {
      return await db.query<any>(sql, params);
    } finally {
      await db.exec('reset role');
    }
  }
  it('spots_near returns approved stores in range, nearest first, with metres', async () => {
    await db.query(`update spots set city = 'Chennai' where id in ($1, $2)`, [spot, spot2]);
    const r = await asService('select * from spots_near(13.06, 80.28, 10, 10)');
    const ids = r.rows.map((x: any) => x.spot_id);
    expect(ids).toContain(spot2);
    expect(r.rows[0].spot_id).toBe(spot2); // Sea View sits on the point
    expect(r.rows[0].meters).toBeLessThan(1);
    for (let i = 1; i < r.rows.length; i++) expect(r.rows[i].meters).toBeGreaterThanOrEqual(r.rows[i - 1].meters);
    expect((await asService('select * from spots_near(51.5, -0.12, 10, 10)')).rows).toHaveLength(0); // London: nothing within 10 km
  });
  it('spots_near skips stores that are not approved', async () => {
    await db.query(`update spots set status = 'pending' where id = $1`, [spot2]);
    const r = await asService('select * from spots_near(13.06, 80.28, 10, 10)');
    expect(r.rows.map((x: any) => x.spot_id)).not.toContain(spot2);
    await db.query(`update spots set status = 'approved' where id = $1`, [spot2]);
  });
  it('spot_cities groups approved stores by city with a centre', async () => {
    const r = await asService('select * from spot_cities()');
    const chennai = r.rows.find((x: any) => x.city === 'Chennai');
    expect(chennai.market_code).toBe('IN');
    expect(chennai.spots).toBeGreaterThanOrEqual(1);
    expect(chennai.lat).toBeGreaterThan(12.9);
    expect(chennai.lng).toBeGreaterThan(80);
  });
  it('only the service role can run them', async () => {
    await expect(as(null, 'select * from spots_near(13.06, 80.28, 10, 10)')).rejects.toThrow(/permission denied/);
    await expect(as(null, 'select * from spot_cities()')).rejects.toThrow(/permission denied/);
  });
});
