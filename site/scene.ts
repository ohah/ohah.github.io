// 3D 그림 만들기: bun run scene maru-layers
// site/scenes/<이름>.py를 Blender(파이썬 모듈 bpy)로 렌더해 .webp·.glb를 만들고, 라벨 좌표를 <이름>.json에 채운다.
import { mkdtemp, rename, rm } from 'node:fs/promises';
import * as path from 'node:path';

const name = process.argv[2],
  dir = path.join(import.meta.dir, 'scenes');
if (!name || !(await Bun.file(path.join(dir, name + '.py')).exists())) {
  console.error(
    '쓰는 법: bun run scene <이름>\n있는 장면: ' +
      [...new Bun.Glob('[!_]*.py').scanSync(dir)].map((f) => f.slice(0, -3)).join(', ')
  );
  process.exit(1);
}
if (!Bun.which('uv')) {
  console.error('uv가 필요합니다: https://docs.astral.sh/uv/');
  process.exit(1);
}
const tmp = await mkdtemp(path.join(dir, '.tmp-'));
try {
  const samples = process.argv[3] ?? '72';
  const p = Bun.spawn(
    [
      'uv',
      'run',
      '--no-project',
      '--python',
      '3.13',
      '--with',
      'bpy',
      'python',
      '-B',
      path.join(dir, name + '.py'),
      tmp,
      samples,
    ],
    { stdout: 'pipe', stderr: 'pipe' }
  );
  const [out, err] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
  ]);
  if ((await p.exited) !== 0) {
    console.error((out + err).slice(-3000));
    process.exit(1);
  }
  const { w, h, anchors } = await Bun.file(tmp + '/anchors.json').json();
  const jf = path.join(dir, name + '.json'),
    old = (await Bun.file(jf).exists())
      ? await Bun.file(jf).json()
      : { labels: Object.keys(anchors).map((key) => ({ key, name: key, text: '' })) };
  const labels = old.labels.map((l: { key: string }) => {
    const a = anchors[l.key];
    if (!a) throw new Error('장면에 없는 라벨: ' + l.key);
    return { ...l, x: a[0], y: a[1] };
  });
  await Bun.write(jf, JSON.stringify({ w, h, labels }, null, 2) + '\n');
  for (const ext of ['webp', 'glb'])
    await rename(tmp + '/' + name + '.' + ext, path.join(dir, name + '.' + ext));
  console.log('완료: ' + name + '.webp, .glb, .json');
} finally {
  await rm(tmp, { recursive: true, force: true });
}
