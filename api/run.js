// POST /api/run — called when a game starts. Issues a one-time run ticket and remembers
// the server time, so a score can't be saved faster than the game allows.
import { redis } from './_lib/store.js';
import { handle, json, newRunId, rateLimit, RUN_TTL } from './_lib/rules.js';

export async function POST(request) {
  return handle(async () => {
    await rateLimit(request, 'run', 40, 600);
    const runId = newRunId();
    await redis([['SET', 'run:' + runId, String(Date.now()), 'EX', String(RUN_TTL)]]);
    return json(200, { runId });
  });
}
