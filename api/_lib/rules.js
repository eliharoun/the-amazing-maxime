// Shared helpers for the leaderboard API: validation, plausibility checks, rate limits, responses.
import { createHash, randomBytes } from 'node:crypto';
import { redis, NotConfigured } from './store.js';

export const RUN_TTL = 3 * 60 * 60; // a run must be saved within 3 hours of starting
export const KEEP = 1000; // entries kept per board
export const WEEK_TTL = 35 * 24 * 60 * 60;
const MAX_BODY = 2048;

export class HttpError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

export function json(status, data, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

/** Wrap a handler: map known errors to clean JSON responses, never leak internals. */
export async function handle(fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof HttpError) return json(err.status, { error: err.message, field: err.field });
    if (err instanceof NotConfigured) return json(503, { error: 'The leaderboard is not set up yet.' });
    console.error('leaderboard error:', err && err.message);
    return json(500, { error: 'Something went wrong. Try again soon.' });
  }
}

export async function readJson(request) {
  const type = request.headers.get('content-type') || '';
  if (!type.includes('application/json')) throw new HttpError(415, 'Expected JSON.');
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'Request too large.');
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v;
  } catch {
    throw new HttpError(400, 'Invalid JSON.');
  }
}

export const newRunId = () => randomBytes(16).toString('base64url'); // 22 chars
const RUN_ID_RE = /^[A-Za-z0-9_-]{22}$/;

// ---------- rate limiting (per client IP, hashed, short-lived keys) ----------
function clientIp(request) {
  const xff = request.headers.get('x-forwarded-for') || '';
  return xff.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
}

export async function rateLimit(request, bucket, max, windowSec) {
  const ipHash = createHash('sha256').update(clientIp(request)).digest('hex').slice(0, 24);
  const key = `rl:${bucket}:${ipHash}`;
  const [, count] = await redis([
    ['SET', key, '0', 'EX', String(windowSec), 'NX'],
    ['INCR', key],
  ]);
  if (Number(count) > max) throw new HttpError(429, 'Whoa, slow down! Try again in a few minutes.');
}

// ---------- names ----------
const NAME_CHARS = /^[\p{L}\p{N} ._'!-]+$/u;
const BLOCK_ANYWHERE = [
  'fuck', 'shit', 'bitch', 'cunt', 'nigg', 'fagg', 'whore', 'slut', 'porn', 'nazi', 'hitler',
  'pussy', 'wank', 'bastard', 'asshole', 'dildo', 'retard', 'penis', 'vagina', 'boob', 'twat',
];
const BLOCK_WORDS = ['ass', 'arse', 'dick', 'cock', 'cum', 'tit', 'tits', 'fag', 'sex', 'rape', 'kkk', 'nude'];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i' };

export function cleanName(raw) {
  return String(raw == null ? '' : raw).normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function isRude(name) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const unleet = [...base].map((c) => LEET[c] || c).join('');
  const squashed = unleet.replace(/[^a-z]/g, '');
  if (BLOCK_ANYWHERE.some((w) => squashed.includes(w))) return true;
  const words = unleet.split(/[^a-z]+/).filter(Boolean);
  return words.some((w) => BLOCK_WORDS.includes(w));
}

export function validName(raw) {
  const name = cleanName(raw);
  if (name.length < 2 || name.length > 16) throw new HttpError(400, 'Names need 2 to 16 letters.', 'name');
  if (!NAME_CHARS.test(name)) throw new HttpError(400, 'Use letters, numbers and spaces only.', 'name');
  if ((name.match(/[\p{L}\p{N}]/gu) || []).length < 2) throw new HttpError(400, 'Names need at least 2 letters.', 'name');
  if (isRude(name)) throw new HttpError(400, 'Please pick a friendlier name.', 'name');
  return name;
}

// ---------- run plausibility ----------
// Keep in sync with speedAt() in js/game.js. Game speed in px/s (40 px = 1 m):
//   340 + 0.2·m until 760 at 2100 m, then 760 + 0.1·(m − 2100) until 1150 at 6000 m.
// In m/s that is dm/dt = 8.5 + 0.005·m, then 19 + 0.0025·(m − 2100), then 28.75.
// This is the fastest anyone can cover a distance (hits and pauses only make it slower).
export function minSeconds(distance) {
  const seg = (d, v0, k) => Math.log(1 + (k * d) / v0) / k; // time to cover d when dm/dt = v0 + k·x
  let t = seg(Math.min(distance, 2100), 8.5, 0.005);
  if (distance > 2100) t += seg(Math.min(distance, 6000) - 2100, 19, 0.0025);
  if (distance > 6000) t += (distance - 6000) / 28.75;
  return t;
}

function int(v, field, max) {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > max) {
    throw new HttpError(400, 'Invalid ' + field + '.', field);
  }
  return v;
}

export function validRun(body) {
  if (typeof body.runId !== 'string' || !RUN_ID_RE.test(body.runId)) throw new HttpError(400, 'Invalid run.', 'runId');
  const distance = int(body.distance, 'distance', 200000);
  const stars = int(body.stars, 'stars', distance + 20);
  const goals = int(body.goals, 'goals', Math.floor(distance / 250));
  const punts = int(body.punts, 'punts', Math.floor(distance / 8) + 5);
  const score = int(body.score, 'score', 10000000);
  if (score !== distance + stars * 10 + goals * 100 + punts * 25) throw new HttpError(422, "That score doesn't add up.");
  return { runId: body.runId, name: validName(body.name), distance, stars, goals, punts, score };
}

// ---------- boards ----------
export function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return d.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
}

export const boardKey = (board, date) => (board === 'week' ? 'lb:week:' + weekKey(date) : 'lb:all');
