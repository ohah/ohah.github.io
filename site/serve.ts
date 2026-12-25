// 정적 파일 서버: preview와 dev가 함께 쓴다
import * as path from 'node:path';

export const resolve = async (root: string, pathname: string) => {
  const p = path.normalize(decodeURIComponent(pathname));
  if (p.startsWith('..')) return null;
  for (const c of p.endsWith('/') ? [p + 'index.html'] : [p, p + '.html', p + '/index.html']) {
    const f = Bun.file(path.join(root, c));
    if (await f.exists()) return f;
  }
  return null;
};

export const port = (fallback: number) => {
  const i = process.argv.indexOf('--port');
  return i > 0 ? Number(process.argv[i + 1]) : fallback;
};

if (import.meta.main) {
  const root = path.join(import.meta.dir, '../dist');
  const s = Bun.serve({
    port: port(4173),
    hostname: '127.0.0.1',
    fetch: async (q) => {
      const f = await resolve(root, new URL(q.url).pathname);
      return f ? new Response(f) : new Response(Bun.file(root + '/404.html'), { status: 404 });
    },
  });
  console.log('미리 보기  ' + s.url);
}
