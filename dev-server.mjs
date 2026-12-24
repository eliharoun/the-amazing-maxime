// Local dev server: serves the game and the /api functions (with an in-memory leaderboard
// unless Upstash credentials are in the environment). Loopback only — this computer only.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 3000;

const vercel = JSON.parse(await readFile(path.join(ROOT, 'vercel.json'), 'utf8'));
const pageHeaders = Object.fromEntries(vercel.headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key, h.value]));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.md': 'text/plain; charset=utf-8',
  '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json',
};
const API = { '/api/run': 'api/run.js', '/api/score': 'api/score.js', '/api/leaderboard': 'api/leaderboard.js' };

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 1e6) throw new Error('body too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${HOST}:${PORT}`);
    if (API[url.pathname]) {
      const mod = await import(pathToFileURL(path.join(ROOT, API[url.pathname])).href);
      const fn = mod[req.method];
      if (!fn) {
        res.writeHead(405, { Allow: Object.keys(mod).join(', ') }).end();
        return;
      }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
      headers.set('x-forwarded-for', req.socket.remoteAddress || '127.0.0.1');
      const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req);
      const response = await fn(new Request(url, { method: req.method, headers, body }));
      res.writeHead(response.status, { ...pageHeaders, ...Object.fromEntries(response.headers) });
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(ROOT, rel));
    const inside = file.startsWith(ROOT + path.sep);
    const hidden = rel.split('/').some((p) => p.startsWith('.')) || rel.startsWith('/api/') || rel.startsWith('/tests/');
    if (!inside || hidden || !(await stat(file).catch(() => null))?.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    res.writeHead(200, { ...pageHeaders, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.writeHead(500).end('Server error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Maxime is running at http://${HOST}:${PORT}  (Ctrl+C to stop)`);
});
