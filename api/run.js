// POST /api/run — called when a game starts. Issues a one-time run ticket and remembers
// the server time, so a score can't be saved faster than the game allows.
import { db } from './_lib/db.js';
import { handle, json, newRunId, rateLimit, RUN_TTL } from './_lib/rules.js';

export async function POST(request) {
  return handle(async () => {
    await rateLimit(request, 'run', 40, 600);
    const runId = newRunId();
    await db.createRun(runId, RUN_TTL);
    return json(200, { runId });
  });
}
