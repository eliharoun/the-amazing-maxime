// POST /api/score — save a finished run to the weekly and all-time boards.
// Each run is its own entry, keyed by the server-issued one-time run ticket, so nobody can
// change anyone else's entry. Names are public labels, not accounts.
import { db } from './_lib/db.js';
import { handle, HttpError, json, minSeconds, rateLimit, readJson, validRun, weekKey } from './_lib/rules.js';

export async function POST(request) {
  return handle(async () => {
    await rateLimit(request, 'score', 30, 600);
    const run = validRun(await readJson(request));

    const elapsed = await db.takeRun(run.runId);
    if (elapsed == null) throw new HttpError(409, 'This run was already saved or has expired.');
    if (elapsed < minSeconds(run.distance) * 0.92 - 1.5) throw new HttpError(422, 'That run was faster than Maxime can go!');

    const r = await db.addEntry({
      id: run.runId,
      name: run.name,
      score: run.score,
      distance: run.distance,
      goals: run.goals,
      stars: run.stars,
      week: weekKey(),
    });
    return json(200, { ok: true, id: run.runId.slice(0, 8), rank: r.rank, total: r.total });
  });
}
