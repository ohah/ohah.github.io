// 배포 전 검사: 깨진 내부 링크·앵커, 변환되지 않은 컴포넌트가 있으면 빌드를 멈춘다
import * as path from 'node:path';

const D = path.join(import.meta.dir, '../dist');
const files = [...new Bun.Glob('**/*.html').scanSync(D)].filter((f) => !f.startsWith('pagefind'));
const toUrl = (f: string) => '/' + f.replace(/index\.html$|\.html$/, '');
const pages = new Map<string, string>();
for (const f of files) pages.set(toUrl(f), await Bun.file(path.join(D, f)).text());
const ids = new Map(
  [...pages].map(([u, t]) => [u, new Set([...t.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]))])
);
const known = new Map<string, boolean>();
const exists = async (p: string) => {
  if (!known.has(p))
    known.set(p, pages.has(p) || pages.has(p + '/') || (await Bun.file(path.join(D, p)).exists()));
  return known.get(p)!;
};
const bad: string[] = [];
let links = 0;
for (const [url, t] of pages) {
  for (const m of t.matchAll(/<(?:a|img|source|video)\b[^>]*? (?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|data:)/.test(m[1])) continue;
    links++;
    const u = new URL(m[1].replace(/&amp;/g, '&'), 'http://x' + url),
      p = decodeURIComponent(u.pathname);
    if (!(await exists(p))) bad.push(url + '  →  ' + m[1] + '  (없는 주소)');
    else if (u.hash && ids.has(p) && !ids.get(p)!.has(decodeURIComponent(u.hash.slice(1))))
      bad.push(url + '  →  ' + m[1] + '  (없는 제목)');
  }
  const text = t.replace(/<(pre|code)[\s\S]*?<\/\1>/g, '');
  for (const m of text.matchAll(
    /@@[SB]\d+@@|\s(?:src|href|style|className)=\{|\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]|(?:<|&lt;)(?:Badge|Comment|CommentFooter|FolderTree|CliLayout)\b|:::\s?(?:info|tip|warning|danger|details)/g
  ))
    bad.push(url + '  변환되지 않음: ' + m[0]);
}
if (bad.length) {
  console.error('문제 ' + bad.length + '개\n' + bad.slice(0, 40).join('\n'));
  process.exit(1);
}
console.log('검사 통과: 페이지 ' + pages.size + '개, 내부 링크 ' + links.toLocaleString() + '개');
