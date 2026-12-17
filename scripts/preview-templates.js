#!/usr/bin/env node
/*
 * Local preview for html-templates/ (the pages pasted into GHL).
 *
 *   npm run preview        ->  http://localhost:8124
 *
 * The templates load styles.css, main.js and every photo from the CDN
 * (https://dgs-omega.vercel.app/...). This server rewrites those URLs to the
 * local copies, so new photos and CSS show up BEFORE they are pushed.
 * Clean URLs work like the live site: /about -> html-templates/about.html,
 * /solutions/crm-funnel-automation -> html-templates/solutions/....
 * /__pages lists every template.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TPL = path.join(ROOT, 'html-templates');
const PORT = Number(process.env.PORT) || 8124;
const CDN = /https:\/\/dgs-(?:omega|assets)\.vercel\.app\//g;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.gif': 'image/gif', '.ico': 'image/x-icon', '.mp4': 'video/mp4',
  '.webm': 'video/webm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
};

function isFile(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }
function inside(base, p) { return p === base || p.startsWith(base + path.sep); }

function listPages(dir = TPL, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && e.name !== 'includes') listPages(p, out);
    else if (e.name.endsWith('.html')) out.push(path.relative(TPL, p).split(path.sep).join('/'));
  }
  return out.sort();
}

// Map a request path to a template (clean URLs) or a repo file (assets).
function resolve(urlPath) {
  const clean = urlPath.replace(/\/+$/, '') || '/index';
  const tries = [
    path.join(TPL, clean + '.html'),
    path.join(TPL, clean),
    path.join(TPL, clean, 'index.html'),
    path.join(ROOT, clean),
  ];
  return tries.find(p => (inside(TPL, p) || inside(ROOT, p)) && isFile(p));
}

function send(res, code, type, body) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
  catch { return send(res, 400, 'text/plain', 'Bad request'); }

  if (urlPath === '/__pages') {
    const links = listPages().map(p => {
      const href = '/' + p.replace(/\.html$/, '');
      return `<li><a href="${href}">${p}</a></li>`;
    }).join('\n');
    return send(res, 200, TYPES['.html'],
      `<!DOCTYPE html><meta charset="utf-8"><title>DGS templates</title>
       <body style="font:15px/1.7 system-ui;margin:40px;columns:3"><h1 style="column-span:all">html-templates (local)</h1><ul>${links}</ul>`);
  }

  const file = resolve(urlPath);
  if (!file) return send(res, 404, 'text/plain', 'Not found: ' + urlPath + '\nAll pages: /__pages');

  const ext = path.extname(file).toLowerCase();
  const type = TYPES[ext] || 'application/octet-stream';
  if (ext === '.html' || ext === '.js' || ext === '.css') {
    // Point CDN URLs at this server so local edits show immediately.
    const text = fs.readFileSync(file, 'utf8').replace(CDN, '/');
    return send(res, 200, type, text);
  }
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});

// If the port is taken (another preview already running), try the next one.
let port = PORT;
server.on('error', err => {
  if (err.code === 'EADDRINUSE' && port < PORT + 20) {
    console.log(`Port ${port} is busy, trying ${port + 1}...`);
    server.listen(++port);
  } else {
    throw err;
  }
});
server.on('listening', () => {
  console.log(`DGS templates preview: http://localhost:${port}/  (all pages: http://localhost:${port}/__pages)`);
  console.log('Press Ctrl+C to stop.');
});
server.listen(port);
