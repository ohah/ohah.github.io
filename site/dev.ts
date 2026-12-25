// 개발 서버: 글·스타일·스크립트를 고치면 열어 둔 화면이 바로 바뀐다
import { watch } from 'node:fs';
import { cp, stat } from 'node:fs/promises';
import * as path from 'node:path';
import { port, resolve } from './serve';

const HERE = import.meta.dir,
  ROOT = path.join(HERE, '..'),
  OUT = path.join(ROOT, '.dev');
const clients = new Set<ReadableStreamDefaultController>();
let error = '';
const send = (type: string, data = '') => {
  for (const c of clients) {
    try {
      c.enqueue('event: ' + type + '\ndata: ' + JSON.stringify(data) + '\n\n');
    } catch {
      clients.delete(c);
    }
  }
};
const run = async (...cmd: string[]) => {
  const p = Bun.spawn(cmd, {
    cwd: ROOT,
    env: { ...process.env, DEV: '1' },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [out, err] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
  ]);
  return { ok: (await p.exited) === 0, out, err };
};
let busy = false,
  again = false;
const build = async (why: string) => {
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  const t = performance.now(),
    r = await run('bun', 'site/build.ts');
  error = r.ok ? '' : r.err.trim();
  console.log(
    r.ok
      ? '빌드 ' + ((performance.now() - t) / 1000).toFixed(1) + '초  ' + why
      : '빌드 실패  ' + why + '\n' + error
  );
  send(r.ok ? 'reload' : 'fail', error);
  busy = false;
  if (again) {
    again = false;
    await build('이어서 바뀐 파일');
  }
};
const CLIENT = `const es = new EventSource('/__events');
es.addEventListener('reload', () => location.reload());
es.addEventListener('css', () => { const l = document.querySelector('link[href^="/assets/style.css"]'); l.href = '/assets/style.css?' + Date.now(); });
es.addEventListener('fail', (e) => { let b = document.getElementById('__err'); if (!b) { b = document.createElement('pre'); b.id = '__err'; b.style.cssText = 'position:fixed;inset:auto 0 0;z-index:99;margin:0;padding:20px;max-height:60vh;overflow:auto;background:#3b0d0a;color:#ffe3df;font:14px/1.6 monospace;white-space:pre-wrap'; document.body.append(b); } b.textContent = '빌드 실패\\n' + JSON.parse(e.data); });`;

await build('처음');
await run('bunx', 'pagefind', '--site', '.dev');
const s = Bun.serve({
  port: port(3000),
  hostname: '127.0.0.1',
  idleTimeout: 0,
  fetch: async (q) => {
    const { pathname } = new URL(q.url);
    if (pathname === '/__dev.js')
      return new Response(CLIENT, { headers: { 'content-type': 'text/javascript' } });
    if (pathname === '/__events') {
      let me: ReadableStreamDefaultController;
      return new Response(
        new ReadableStream({
          start(c) {
            me = c;
            clients.add(c);
            c.enqueue(': 연결\n\n');
            if (error) c.enqueue('event: fail\ndata: ' + JSON.stringify(error) + '\n\n');
          },
          cancel() {
            clients.delete(me);
          },
        }),
        { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' } }
      );
    }
    const f = await resolve(OUT, pathname);
    return new Response(f ?? Bun.file(OUT + '/404.html'), {
      status: f ? 200 : 404,
      headers: { 'cache-control': 'no-store' },
    });
  },
});
console.log('개발 서버  ' + s.url);

// 빌드가 파일을 복사하기만 해도 macOS가 변경 신호를 보낸다. 수정 시각이 달라진 파일만 진짜로 본다.
const mtime = (f: string) =>
  stat(f).then(
    (s) => (s.isDirectory() ? -1 : s.mtimeMs),
    () => 0
  );
const seen = new Map<string, number>();
for (const dir of ['docs', 'site'])
  for await (const f of new Bun.Glob(dir + '/**/*').scan(ROOT))
    seen.set(f, await mtime(path.join(ROOT, f)));

let timer: Timer | undefined;
const changed = (dir: string) => async (_: string, name: string | null) => {
  if (!name || /(^|\/)\.|~$/.test(name)) return;
  const key = dir + '/' + name,
    now = await mtime(path.join(ROOT, key));
  if (now === -1 || now === (seen.get(key) ?? 0)) return;
  if (now) seen.set(key, now);
  else seen.delete(key);
  if (dir === 'site' && name === 'style.css') {
    void cp(HERE + '/style.css', OUT + '/assets/style.css').then(() => send('css'));
    return;
  }
  clearTimeout(timer);
  timer = setTimeout(() => void build(key), 80);
};
watch(path.join(ROOT, 'docs'), { recursive: true }, changed('docs'));
watch(HERE, { recursive: true }, changed('site'));
