// Run with: npm test
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { POST as startRun } from '../api/run.js';
import { POST as saveScore } from '../api/score.js';
import { GET as getBoard } from '../api/leaderboard.js';
import { backdateRun, resetMemoryStore } from '../api/_lib/db.js';
import { minSeconds, validName, weekKey } from '../api/_lib/rules.js';

let ipCounter = 0;
function req(method, url, body, ip) {
  return new Request('http://localhost' + url, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip || '10.0.0.' + (++ipCounter % 250) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}
const run = (distance, extra = {}) => {
  const stars = extra.stars ?? 3;
  const goals = extra.goals ?? Math.floor(distance / 250);
  const punts = extra.punts ?? 0;
  return { name: 'Maxime', distance, stars, goals, punts, score: distance + stars * 10 + goals * 100 + punts * 25, ...extra };
};

async function ticket(secondsAgo = 0) {
  const res = await startRun(req('POST', '/api/run', {}));
  assert.equal(res.status, 200);
  const { runId } = await res.json();
  assert.match(runId, /^[A-Za-z0-9_-]{22}$/);
  if (secondsAgo) backdateRun(runId, secondsAgo);
  return runId;
}

beforeEach(() => resetMemoryStore());

test('a real run is saved and ranked on both boards', async () => {
  const runId = await ticket(600);
  const res = await saveScore(req('POST', '/api/score', { runId, ...run(1200) }));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data.rank, { all: 1, week: 1 });

  const board = await (await getBoard(req('GET', '/api/leaderboard?board=week'))).json();
  assert.equal(board.entries.length, 1);
  assert.equal(board.entries[0].name, 'Maxime');
  assert.equal(board.entries[0].distance, 1200);
  assert.equal(board.entries[0].id, runId.slice(0, 8));
  assert.equal(board.week, weekKey());
});

test('boards are sorted best first and keep separate entries per run', async () => {
  for (const [name, d] of [['Ana', 300], ['Ben', 900], ['Cy', 600], ['Ben', 100]]) {
    const runId = await ticket(600);
    const r = await saveScore(req('POST', '/api/score', { runId, ...run(d), name }));
    assert.equal(r.status, 200);
  }
  const board = await (await getBoard(req('GET', '/api/leaderboard?board=all'))).json();
  assert.deepEqual(board.entries.map((e) => [e.rank, e.name, e.distance]), [[1, 'Ben', 900], [2, 'Cy', 600], [3, 'Ana', 300], [4, 'Ben', 100]]);
  assert.equal(board.total, 4);
});

test('a run ticket can only be used once', async () => {
  const runId = await ticket(600);
  assert.equal((await saveScore(req('POST', '/api/score', { runId, ...run(100) }))).status, 200);
  const again = await saveScore(req('POST', '/api/score', { runId, ...run(100) }));
  assert.equal(again.status, 409);
});

test('unknown or malformed run tickets are rejected', async () => {
  const fake = 'A'.repeat(22);
  assert.equal((await saveScore(req('POST', '/api/score', { runId: fake, ...run(50) }))).status, 409);
  assert.equal((await saveScore(req('POST', '/api/score', { runId: '../../etc', ...run(50) }))).status, 400);
});

test('scores faster than the game allows are rejected', async () => {
  const runId = await ticket(); // just started
  const res = await saveScore(req('POST', '/api/score', { runId, ...run(3000) }));
  assert.equal(res.status, 422);
});

test("scores that don't add up are rejected", async () => {
  const runId = await ticket(600);
  const res = await saveScore(req('POST', '/api/score', { runId, ...run(500), score: 999999 }));
  assert.equal(res.status, 422);
  const tooManyGoals = await saveScore(req('POST', '/api/score', { runId: await ticket(600), ...run(500, { goals: 9 }) }));
  assert.equal(tooManyGoals.status, 400);
});

test('bad names are rejected, markup never gets in', async () => {
  for (const name of ['<img src=x onerror=alert(1)>', 'a', 'x'.repeat(17), 'Sh1t head', '   ', '!!', 'Big Dick']) {
    const res = await saveScore(req('POST', '/api/score', { runId: await ticket(600), ...run(100), name }));
    assert.equal(res.status, 400, name);
    assert.equal((await res.json()).field, 'name', name);
  }
  assert.equal(validName('  Zoé   10 '), 'Zoé 10');
  assert.equal(validName('Cassandra'), 'Cassandra'); // contains "ass" inside a word: allowed
});

test('wrong content type, bad JSON and huge bodies are rejected', async () => {
  const runId = await ticket(600);
  const text = new Request('http://localhost/api/score', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'hi' });
  assert.equal((await saveScore(text)).status, 415);
  assert.equal((await saveScore(req('POST', '/api/score', '{nope'))).status, 400);
  assert.equal((await saveScore(req('POST', '/api/score', { runId, ...run(10), pad: 'x'.repeat(3000) }))).status, 413);
});

test('rate limit kicks in per client', async () => {
  let last;
  for (let i = 0; i < 42; i++) last = await startRun(req('POST', '/api/run', {}, '9.9.9.9'));
  assert.equal(last.status, 429);
  const other = await startRun(req('POST', '/api/run', {}, '8.8.8.8'));
  assert.equal(other.status, 200);
});

test('preview and production boards are kept separate', async () => {
  const save = async (env, name) => {
    process.env.VERCEL_ENV = env;
    const runId = await ticket(600);
    const r = await saveScore(req('POST', '/api/score', { runId, ...run(500), name }));
    assert.equal(r.status, 200);
  };
  try {
    await save('preview', 'Preview Kid');
    await save('production', 'Real Kid');
    process.env.VERCEL_ENV = 'production';
    const prod = await (await getBoard(req('GET', '/api/leaderboard?board=all'))).json();
    assert.deepEqual(prod.entries.map((e) => e.name), ['Real Kid']);
    process.env.VERCEL_ENV = 'preview';
    const prev = await (await getBoard(req('GET', '/api/leaderboard?board=all'))).json();
    assert.deepEqual(prev.entries.map((e) => e.name), ['Preview Kid']);
    // a ticket issued in preview can't be redeemed in production
    const runId = await ticket(600);
    process.env.VERCEL_ENV = 'production';
    assert.equal((await saveScore(req('POST', '/api/score', { runId, ...run(100) }))).status, 409);
  } finally {
    delete process.env.VERCEL_ENV;
  }
});

test('minSeconds matches the game speed curve (numeric integration of speedAt)', () => {
  // same curve as speedAt() in js/game.js
  const speedAt = (m) => (m <= 2100 ? 340 + 0.2 * m : Math.min(1150, 760 + (m - 2100) * 0.1));
  let m = 0;
  let t = 0;
  const dt = 0.002;
  for (const target of [100, 1000, 2100, 3000, 6000, 9000]) {
    while (m < target) {
      m += (speedAt(m) / 40) * dt;
      t += dt;
    }
    const err = Math.abs(minSeconds(target) - t) / t;
    assert.ok(err < 0.002, `distance ${target}: formula ${minSeconds(target).toFixed(2)}s vs simulated ${t.toFixed(2)}s`);
  }
  assert.equal(minSeconds(0), 0);
});

test('without credentials on Vercel, the API reports not configured instead of using memory', async () => {
  process.env.LEADERBOARD_REQUIRE_STORE = '1';
  try {
    const res = await startRun(req('POST', '/api/run', {}));
    assert.equal(res.status, 503);
  } finally {
    delete process.env.LEADERBOARD_REQUIRE_STORE;
  }
});
