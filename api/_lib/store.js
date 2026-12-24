// Tiny Redis client for the leaderboard.
// - On Vercel: talks to Upstash Redis over its REST API (no npm dependencies).
//   Credentials come only from environment variables set by the Vercel integration.
// - Locally (no credentials, not on Vercel): an in-memory store so the game can be tested offline.

const REST_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
const REST_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';

export class NotConfigured extends Error {}

/** Run several Redis commands in one round trip. Returns an array of results. */
export async function redis(commands) {
  if (REST_URL && REST_TOKEN) {
    const res = await fetch(REST_URL.replace(/\/+$/, '') + '/pipeline', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + REST_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
    });
    if (!res.ok) throw new Error('store responded ' + res.status);
    const out = await res.json();
    return out.map((r) => {
      if (r && r.error) throw new Error('store error: ' + r.error);
      return r ? r.result : null;
    });
  }
  // Never silently fall back to memory in a deployed environment.
  if (process.env.VERCEL || process.env.LEADERBOARD_REQUIRE_STORE) throw new NotConfigured('leaderboard store not configured');
  return commands.map((c) => memory(c));
}

// ---------------------------------------------------------------------------
// In-memory stand-in (local development and tests only)
// ---------------------------------------------------------------------------
const mem = new Map(); // key -> { type, value, expireAt }

export function resetMemoryStore() {
  mem.clear();
}

function live(key) {
  const e = mem.get(key);
  if (!e) return null;
  if (e.expireAt && e.expireAt <= Date.now()) {
    mem.delete(key);
    return null;
  }
  return e;
}

function zsorted(z) {
  // ascending by score, then member (Redis order)
  return [...z.entries()].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

function memory(cmd) {
  const [op, key, ...args] = cmd.map((x, i) => (i === 0 ? String(x).toUpperCase() : x));
  switch (op) {
    case 'SET': {
      const opts = args.slice(1).map((a) => String(a).toUpperCase());
      if (opts.includes('NX') && live(key)) return null;
      const exI = opts.indexOf('EX');
      const expireAt = exI >= 0 ? Date.now() + Number(args[exI + 2]) * 1000 : 0;
      mem.set(key, { type: 'str', value: String(args[0]), expireAt });
      return 'OK';
    }
    case 'GETDEL': {
      const e = live(key);
      if (!e) return null;
      mem.delete(key);
      return e.value;
    }
    case 'INCR': {
      const e = live(key);
      const n = (e ? Number(e.value) : 0) + 1;
      mem.set(key, { type: 'str', value: String(n), expireAt: e ? e.expireAt : 0 });
      return n;
    }
    case 'EXPIRE': {
      const e = live(key);
      if (!e) return 0;
      e.expireAt = Date.now() + Number(args[0]) * 1000;
      return 1;
    }
    case 'ZADD': {
      let e = live(key);
      if (!e) {
        e = { type: 'zset', value: new Map(), expireAt: 0 };
        mem.set(key, e);
      }
      const isNew = !e.value.has(args[1]);
      e.value.set(String(args[1]), Number(args[0]));
      return isNew ? 1 : 0;
    }
    case 'ZCARD': {
      const e = live(key);
      return e ? e.value.size : 0;
    }
    case 'ZREVRANK': {
      const e = live(key);
      if (!e || !e.value.has(args[0])) return null;
      const desc = zsorted(e.value).reverse();
      return desc.findIndex(([m]) => m === args[0]);
    }
    case 'ZRANGE': {
      // only the form used here: ZRANGE key start stop REV WITHSCORES
      const e = live(key);
      if (!e) return [];
      const desc = zsorted(e.value).reverse();
      const start = Number(args[0]);
      const stop = Number(args[1]);
      const slice = desc.slice(start, stop < 0 ? desc.length + stop + 1 : stop + 1);
      return slice.flatMap(([m, s]) => [m, String(s)]);
    }
    case 'ZREMRANGEBYRANK': {
      const e = live(key);
      if (!e) return 0;
      const asc = zsorted(e.value);
      const n = asc.length;
      let start = Number(args[0]);
      let stop = Number(args[1]);
      if (start < 0) start = n + start;
      if (stop < 0) stop = n + stop;
      start = Math.max(0, start);
      stop = Math.min(n - 1, stop);
      let removed = 0;
      for (let i = start; i <= stop; i++) {
        e.value.delete(asc[i][0]);
        removed++;
      }
      return removed;
    }
    default:
      throw new Error('memory store: unsupported command ' + op);
  }
}
