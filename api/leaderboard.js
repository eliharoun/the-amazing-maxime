// GET /api/leaderboard?board=week|all — top 10 runs.
import { db } from './_lib/db.js';
import { handle, json, rateLimit, weekKey } from './_lib/rules.js';

export async function GET(request) {
  return handle(async () => {
    await rateLimit(request, 'board', 120, 600);
    const board = new URL(request.url).searchParams.get('board') === 'week' ? 'week' : 'all';
    const { entries, total } = await db.top(board, weekKey(), 10);
    return json(200, {
      board,
      week: weekKey(),
      total: Number(total) || 0,
      entries: entries.map((e, i) => ({
        rank: i + 1,
        id: String(e.id || '').slice(0, 8),
        name: String(e.name || '').slice(0, 16),
        score: Number(e.score) || 0,
        distance: Number(e.distance) || 0,
        goals: Number(e.goals) || 0,
        at: Number(e.at) || 0,
      })),
    }, { 'Cache-Control': 'public, max-age=0, s-maxage=5, stale-while-revalidate=30' });
  });
}
