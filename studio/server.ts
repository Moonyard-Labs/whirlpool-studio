import { createServer } from 'node:http';
import { createReadStream, statSync, readFileSync, mkdirSync, rmdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { timeline } from './timeline.ts';
import { Comfy, processJob } from './comfy.ts';
import { propose } from './agent.ts';
import { Store } from './store.ts';
import { assetName, command } from './model.ts';
const port = Number(process.env.PORT || 4321),
  host = '127.0.0.1:' + port;
const running = new Set<string>();
const comfy = new Comfy(process.env.COMFY_URL || 'http://127.0.0.1:8188', process.env.COMFY_TOKEN);
const db = new Store(process.env.WHIRLPOOL_HOME || join(homedir(), 'Whirlpool'));
const lock = join(db.root, '.studio-lock');
mkdirSync(lock);
process.on('exit', () => rmdirSync(lock));
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.once(sig, () => process.exit());
createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');
  const url = req.url || '';
  try {
    if (req.headers.host !== host) throw Error('Use http://' + host);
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
    if (req.method === 'GET' && (url === '/' || /^\/assets\/[\w.-]+\.(css|js)$/.test(url))) {
      res.setHeader(
        'Content-Type',
        url === '/' ? 'text/html' : url.endsWith('.css') ? 'text/css' : 'text/javascript',
      );
      res.end(readFileSync(join('node_modules/.whirlpool', url === '/' ? 'index.html' : url)));
      return;
    }
    if (
      req.method !== 'POST' ||
      url !== '/api' ||
      req.headers.origin !== 'http://' + host ||
      req.headers['content-type'] !== 'application/json'
    )
      throw Error('Invalid request');
    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of req) {
      if ((size += part.length) > 96000000) throw Error('Request too large');
      parts.push(part);
    }
    const c = command.parse(JSON.parse(Buffer.concat(parts).toString()));
    if ('project' in c && running.has(c.project) && c.op !== 'open')
      throw Error('Generation request in progress; retry when finished');
    let result;
    if (c.op === 'submit' || c.op === 'refresh' || c.op === 'cancel') {
      running.add(c.project);
      try {
        result = await processJob(db, comfy, c);
      } finally {
        running.delete(c.project);
      }
    } else if (
      c.op === 'readCut' ||
      c.op === 'recordCut' ||
      c.op === 'suggestCut' ||
      c.op === 'forkCut' ||
      c.op === 'compose'
    ) {
      result = await timeline(db, c);
    } else result = c.op === 'propose' ? await propose(c.ask, db.current(c.project, c.head)) : db.run(c);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(result));
  } catch (e) {
    const error = e instanceof Error ? e.message : 'Request failed';
    console.error(JSON.stringify({ error }));
    res.writeHead(400);
    res.end(JSON.stringify({ error }));
  }
}).listen(port, '127.0.0.1', () => console.log('Whirlpool Studio http://' + host));
