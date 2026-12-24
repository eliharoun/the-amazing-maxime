// POST /api/score — save a finished run to the weekly and all-time boards.
// Each run is its own entry, keyed by the server-issued one-time run ticket, so nobody can
// change anyone else's entry. Names are public labels, not accounts.
import { redis } from './_lib/store.js';
import { boardKey, handle, HttpError, json, KEEP, minSeconds, rateLimit, readJson, validRun, WEEK_TTL } from './_lib/rules.js';

export async function POST(request) {
  return handle(async () => {
    await rateLimit(request, 'score', 30, 600);
    const run = validRun(await readJson(request));

    const [started] = await redis([['GETDEL', 'run:' + run.runId]]);
    if (!started) throw new HttpError(409, 'This run was already saved or has expired.');
    const elapsed = (Date.now() - Number(started)) / 1000;
    if (elapsed < minSeconds(run.distance) * 0.92 - 1.5) throw new HttpError(422, 'That run was faster than Maxime can go!');

    const member = JSON.stringify({ i: run.runId, n: run.name, d: run.distance, g: run.goals, s: run.stars, t: Date.now() });
    const all = boardKey('all');
    const week = boardKey('week');
    const r = await redis([
      ['ZADD', all, String(run.score), member],
      ['ZADD', week, String(run.score), member],
      ['EXPIRE', week, String(WEEK_TTL)],
      ['ZREVRANK', all, member],
      ['ZREVRANK', week, member],
      ['ZCARD', all],
      ['ZCARD', week],
      ['ZREMRANGEBYRANK', all, '0', String(-(KEEP + 1))],
      ['ZREMRANGEBYRANK', week, '0', String(-(KEEP + 1))],
    ]);
    return json(200, {
      ok: true,
      id: run.runId.slice(0, 8),
      rank: { all: Number(r[3]) + 1, week: Number(r[4]) + 1 },
      total: { all: Number(r[5]), week: Number(r[6]) },
    });
  });
}
