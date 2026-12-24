// GET /api/leaderboard?board=week|all — top 10 runs.
import { redis } from './_lib/store.js';
import { boardKey, handle, json, rateLimit, weekKey } from './_lib/rules.js';

export async function GET(request) {
  return handle(async () => {
    await rateLimit(request, 'board', 120, 600);
    const board = new URL(request.url).searchParams.get('board') === 'week' ? 'week' : 'all';
    const [flat, total] = await redis([
      ['ZRANGE', boardKey(board), '0', '9', 'REV', 'WITHSCORES'],
      ['ZCARD', boardKey(board)],
    ]);
    const entries = [];
    for (let i = 0; i + 1 < (flat || []).length; i += 2) {
      let m;
      try { m = JSON.parse(flat[i]); } catch { continue; }
      entries.push({
        rank: entries.length + 1,
        id: String(m.i || '').slice(0, 8),
        name: String(m.n || '').slice(0, 16),
        score: Number(flat[i + 1]) || 0,
        distance: Number(m.d) || 0,
        goals: Number(m.g) || 0,
        at: Number(m.t) || 0,
      });
    }
    return json(200, { board, week: weekKey(), total: Number(total) || 0, entries }, {
      'Cache-Control': 'public, max-age=0, s-maxage=5, stale-while-revalidate=30',
    });
  });
}
