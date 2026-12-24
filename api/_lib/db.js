// Leaderboard storage.
// - Deployed: Postgres on Neon (Vercel Storage), via Neon's serverless HTTP driver.
//   The connection string comes only from the DATABASE_URL environment variable.
// - Locally (no DATABASE_URL, not on Vercel): an in-memory store so the game can be tested offline.
// Every row is tagged with the environment (production / preview / dev) so preview deployments
// and local testing never touch the real leaderboard.
import { neon } from '@neondatabase/serverless';

export class NotConfigured extends Error {}

const dbUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const boardEnv = () => process.env.VERCEL_ENV || 'dev';

function backend() {
  if (dbUrl()) return pg;
  // Never silently fall back to memory in a deployed environment.
  if (process.env.VERCEL || process.env.LEADERBOARD_REQUIRE_STORE) throw new NotConfigured('leaderboard database not configured');
  return memory;
}

export const db = {
  /** Count one request for a rate-limit key; returns the count inside the current window. */
  hit: (key, windowSec) => backend().hit(boardEnv() + ':' + key, windowSec),
  /** Remember that a run started now (server clock). */
  createRun: (id, ttlSec) => backend().createRun(id, boardEnv(), ttlSec),
  /** Use up a run ticket. Returns seconds since it started, or null if unknown/used/expired. */
  takeRun: (id) => backend().takeRun(id, boardEnv()),
  /** Save a finished run and return its rank on both boards. */
  addEntry: (entry) => backend().addEntry({ ...entry, env: boardEnv() }),
  /** Top runs for 'week' or 'all'. */
  top: (board, week, limit) => backend().top(board, week, limit, boardEnv()),
};

// ---------------------------------------------------------------------------
// Postgres (Neon)
// ---------------------------------------------------------------------------
let sqlFn = null;
let schemaReady = null;
const PRUNE_AFTER_DAYS = 40; // keep the all-time top 1000 forever, prune older rows below that
const KEEP_ALL_TIME = 1000;

function sql() {
  if (!sqlFn) sqlFn = neon(dbUrl());
  return sqlFn;
}

function ensureSchema() {
  if (!schemaReady) {
    const q = sql();
    schemaReady = q
      .transaction([
        q`select pg_advisory_xact_lock(7342001)`, // serialize first-time setup across cold starts
        q`create table if not exists lb_entries (
            id text primary key,
            env text not null,
            name text not null,
            score integer not null,
            distance integer not null,
            goals integer not null,
            stars integer not null,
            week text not null,
            created_at timestamptz not null default now()
          )`,
        q`create index if not exists lb_entries_all on lb_entries (env, score desc, created_at)`,
        q`create index if not exists lb_entries_week on lb_entries (env, week, score desc, created_at)`,
        q`create table if not exists lb_runs (
            id text primary key,
            env text not null,
            started_at timestamptz not null default now(),
            expires_at timestamptz not null
          )`,
        q`create table if not exists lb_rate (
            key text primary key,
            count integer not null,
            reset_at timestamptz not null
          )`,
      ])
      .catch((err) => {
        schemaReady = null;
        throw err;
      });
  }
  return schemaReady;
}

const pg = {
  async hit(key, windowSec) {
    await ensureSchema();
    const q = sql();
    const rows = await q`
      insert into lb_rate (key, count, reset_at)
      values (${key}, 1, now() + make_interval(secs => ${windowSec}))
      on conflict (key) do update set
        count = case when lb_rate.reset_at <= now() then 1 else lb_rate.count + 1 end,
        reset_at = case when lb_rate.reset_at <= now() then excluded.reset_at else lb_rate.reset_at end
      returning count`;
    if (Math.random() < 0.02) {
      await q.transaction([
        q`delete from lb_rate where reset_at < now() - interval '1 hour'`,
        q`delete from lb_runs where expires_at < now()`,
      ]);
    }
    return Number(rows[0].count);
  },

  async createRun(id, env, ttlSec) {
    await ensureSchema();
    const q = sql();
    await q`insert into lb_runs (id, env, expires_at) values (${id}, ${env}, now() + make_interval(secs => ${ttlSec}))`;
  },

  async takeRun(id, env) {
    await ensureSchema();
    const q = sql();
    // delete ... returning makes the ticket single-use even under concurrent requests
    const rows = await q`
      delete from lb_runs
      where id = ${id} and env = ${env} and expires_at > now()
      returning extract(epoch from (now() - started_at)) as elapsed`;
    return rows.length ? Number(rows[0].elapsed) : null;
  },

  async addEntry(e) {
    await ensureSchema();
    const q = sql();
    const [, ranks] = await q.transaction([
      q`insert into lb_entries (id, env, name, score, distance, goals, stars, week)
        values (${e.id}, ${e.env}, ${e.name}, ${e.score}, ${e.distance}, ${e.goals}, ${e.stars}, ${e.week})`,
      q`select
          (select count(*) from lb_entries where env = ${e.env} and score > ${e.score})::int + 1 as rank_all,
          (select count(*) from lb_entries where env = ${e.env} and week = ${e.week} and score > ${e.score})::int + 1 as rank_week,
          (select count(*) from lb_entries where env = ${e.env})::int as total_all,
          (select count(*) from lb_entries where env = ${e.env} and week = ${e.week})::int as total_week`,
    ]);
    if (Math.random() < 0.02) {
      await q`
        delete from lb_entries
        where env = ${e.env}
          and created_at < now() - make_interval(days => ${PRUNE_AFTER_DAYS})
          and id not in (select id from lb_entries where env = ${e.env} order by score desc limit ${KEEP_ALL_TIME})`;
    }
    const r = ranks[0];
    return { rank: { all: r.rank_all, week: r.rank_week }, total: { all: r.total_all, week: r.total_week } };
  },

  async top(board, week, limit, env) {
    await ensureSchema();
    const q = sql();
    const [rows, counts] =
      board === 'week'
        ? await q.transaction([
            q`select id, name, score, distance, goals, (extract(epoch from created_at) * 1000)::bigint as at
              from lb_entries where env = ${env} and week = ${week}
              order by score desc, created_at asc limit ${limit}`,
            q`select count(*)::int as total from lb_entries where env = ${env} and week = ${week}`,
          ])
        : await q.transaction([
            q`select id, name, score, distance, goals, (extract(epoch from created_at) * 1000)::bigint as at
              from lb_entries where env = ${env}
              order by score desc, created_at asc limit ${limit}`,
            q`select count(*)::int as total from lb_entries where env = ${env}`,
          ]);
    return { entries: rows, total: counts[0].total };
  },
};

// ---------------------------------------------------------------------------
// In-memory stand-in (local development and tests only)
// ---------------------------------------------------------------------------
const mem = { rate: new Map(), runs: new Map(), entries: [] };

export function resetMemoryStore() {
  mem.rate.clear();
  mem.runs.clear();
  mem.entries.length = 0;
}

/** Test helper: pretend a run started `seconds` ago (memory store only). */
export function backdateRun(id, seconds) {
  for (const r of mem.runs.values()) if (r.id === id) r.startedAt -= seconds * 1000;
}

const byRank = (a, b) => b.score - a.score || a.createdAt - b.createdAt;

const memory = {
  async hit(key, windowSec) {
    const now = Date.now();
    const r = mem.rate.get(key);
    if (!r || r.resetAt <= now) {
      mem.rate.set(key, { count: 1, resetAt: now + windowSec * 1000 });
      return 1;
    }
    r.count++;
    return r.count;
  },
  async createRun(id, env, ttlSec) {
    mem.runs.set(env + ':' + id, { id, startedAt: Date.now(), expiresAt: Date.now() + ttlSec * 1000 });
  },
  async takeRun(id, env) {
    const k = env + ':' + id;
    const r = mem.runs.get(k);
    if (!r || r.expiresAt <= Date.now()) return null;
    mem.runs.delete(k);
    return (Date.now() - r.startedAt) / 1000;
  },
  async addEntry(e) {
    mem.entries.push({ ...e, createdAt: Date.now() });
    const mine = mem.entries.filter((x) => x.env === e.env);
    const week = mine.filter((x) => x.week === e.week);
    return {
      rank: { all: mine.filter((x) => x.score > e.score).length + 1, week: week.filter((x) => x.score > e.score).length + 1 },
      total: { all: mine.length, week: week.length },
    };
  },
  async top(board, week, limit, env) {
    const list = mem.entries.filter((x) => x.env === env && (board !== 'week' || x.week === week)).sort(byRank);
    return {
      entries: list.slice(0, limit).map((x) => ({ id: x.id, name: x.name, score: x.score, distance: x.distance, goals: x.goals, at: x.createdAt })),
      total: list.length,
    };
  },
};
