import { createServer } from 'node:http';
import { createReadStream, statSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createWorkspace } from './service.ts';
import { assetName } from './model.ts';
const port = Number(process.env.PORT || 4321),
  host = '127.0.0.1:' + port;
const serveHost = process.env.STUDIO_TAILSCALE_HOST;
const serveUser = process.env.STUDIO_TAILSCALE_USER;
const edits = new URL('../node_modules/.whirlpool/edits.mjs', import.meta.url).href;
const { db, execute } = createWorkspace((await import(edits)).applyEdits);
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.once(sig, () => process.exit());
createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');
  const url = req.url || '';
  try {
    // Tailscale Serve strips client identity headers and injects its authenticated login.
    // Keep this listener loopback-only; never expose it via an arbitrary reverse proxy.
    const local = req.headers.host === host && !req.headers['x-forwarded-for'];
    if (
      !local &&
      !(
        serveHost &&
        serveUser &&
        req.headers.host === serveHost &&
        req.headers['tailscale-user-login'] === serveUser
      )
    ) {
      res.writeHead(403);
      res.end('Studio access denied');
      return;
    }
    const origin = local ? 'http://' + host : 'https://' + serveHost;
    if (req.method === 'GET' && url.startsWith('/media/')) {
      const [, , key, name] = url.split('/');
      const file = assetName.parse(name),
        ext = file.split('.')[1];
      res.setHeader(
        'Content-Type',
        (
          {
            jpg: 'image/jpeg',
            webp: 'image/webp',
            png: 'image/png',
            webm: 'video/webm',
            mp4: 'video/mp4',
          } as Record<string, string>
        )[ext],
      );
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      const path = join(db.dir(key), 'media', file),
        size = statSync(path).size;
      res.setHeader('Accept-Ranges', 'bytes');
      const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
      const start = Number(range?.[1] || 0),
        end = Math.min(size - 1, Number(range?.[2] || size - 1));
      if (start > end) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + size });
        res.end();
        return;
      }
      if (range) {
        res.statusCode = 206;
        res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
      }
      res.setHeader('Content-Length', end - start + 1);
      const stream = createReadStream(path, { start, end });
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      stream.pipe(res);
      return;
    }
    if (
      req.method === 'GET' &&
      (url === '/' || url === '/mark.svg' || /^\/assets\/[\w.-]+\.(css|js|ttf)$/.test(url))
    ) {
      res.setHeader(
        'Content-Type',
        url === '/'
          ? 'text/html'
          : url.endsWith('.ttf')
            ? 'font/ttf'
            : url === '/mark.svg'
              ? 'image/svg+xml'
              : url.endsWith('.css')
                ? 'text/css'
                : 'text/javascript',
      );
      res.end(readFileSync(join('node_modules/.whirlpool', url === '/' ? 'workspace.html' : url)));
      return;
    }
    if (
      req.method !== 'POST' ||
      url !== '/api' ||
      req.headers.origin !== origin ||
      req.headers['content-type'] !== 'application/json'
    )
      throw Error('Invalid request');
    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of req) {
      if ((size += part.length) > 96000000) throw Error('Request too large');
      parts.push(part);
    }
    const result = await execute(JSON.parse(Buffer.concat(parts).toString()));
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(result));
  } catch (e) {
    const error = e instanceof Error ? e.message : 'Request failed';
    console.error(JSON.stringify({ error }));
    res.writeHead(400);
    res.end(JSON.stringify({ error }));
  }
}).listen(port, '127.0.0.1', () => console.log('Whirlpool Studio http://' + host));
