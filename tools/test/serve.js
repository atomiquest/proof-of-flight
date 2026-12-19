#!/usr/bin/env node
/* Proof of Flight · tools/test/serve.js · owner CORE · static server for the repo root, Cache-Control no-store (CommonJS) · public API: start({root, port}) */
'use strict';

// node tools/test/serve.js [port]    prints "PORT n" (a free port unless one is given) and serves until killed.
// require('./serve').start({root, port}) -> Promise<{ port, base, close() }> for the runner.

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.gltf': 'model/gltf+json',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function send(res, status, headers, body) {
  res.writeHead(status, Object.assign({ 'Cache-Control': 'no-store' }, headers));
  res.end(body);
}

function handler(root) {
  const rootSep = root.endsWith(path.sep) ? root : root + path.sep;
  return (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { Allow: 'GET, HEAD' }, '');
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch (e) { return send(res, 400, {}, 'bad request'); }
    // Browsers ask for /favicon.ico on their own; the game ships none, so answer "no content".
    if (pathname === '/favicon.ico') return send(res, 204, {}, '');
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.normalize(path.join(root, pathname));
    if (file !== root && !file.startsWith(rootSep)) return send(res, 403, {}, 'forbidden');
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return send(res, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'not found: ' + pathname);
      const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Cache-Control': 'no-store' });
      if (req.method === 'HEAD') return res.end();
      const stream = fs.createReadStream(file);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    });
  };
}

function start(opts) {
  const o = opts || {};
  const root = path.resolve(o.root || ROOT);
  const server = http.createServer(handler(root));
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port || 0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({ port, base: 'http://127.0.0.1:' + port + '/', root, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}

module.exports = { start, MIME, ROOT };

if (require.main === module) {
  start({ port: Number(process.argv[2]) || 0 }).then((s) => {
    process.stdout.write('PORT ' + s.port + '\n');
  }).catch((e) => {
    process.stderr.write('serve.js: ' + e.message + '\n');
    process.exit(1);
  });
}
