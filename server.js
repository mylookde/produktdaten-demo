// Lokaler Entwicklungsserver: liefert public/ aus und leitet /api/* an dieselben Funktionen
// weiter, die auf Vercel laufen.  Start: npm run dev
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(path.dirname(fileURLToPath(import.meta.url))); // läuft auch, wenn von woanders gestartet

if (fs.existsSync('.env')) for (const z of fs.readFileSync('.env', 'utf8').split('\n')) {
  const m = z.match(/^\s*([A-Z_]+)\s*=\s*(.+?)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const api = {
  '/api/aufbereiten': (await import('./api/aufbereiten.js')).default,
  '/api/aendern': (await import('./api/aendern.js')).default,
};
const TYP = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (api[url.pathname]) return api[url.pathname](req, res);
  const datei = path.join('public', path.normalize(url.pathname === '/' ? 'index.html' : url.pathname).replace(/^(\.\.[/\\])+/, ''));
  if (!datei.startsWith('public') || !fs.existsSync(datei) || fs.statSync(datei).isDirectory()) { res.statusCode = 404; return res.end('Nicht gefunden'); }
  res.setHeader('content-type', TYP[path.extname(datei)] || 'application/octet-stream');
  res.setHeader('cache-control', 'no-store');
  res.end(fs.readFileSync(datei));
}).listen(process.env.PORT || 3210, () => console.log(`Prototyp läuft auf http://localhost:${process.env.PORT || 3210}`));
