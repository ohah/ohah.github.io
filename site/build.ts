import MarkdownIt from 'markdown-it';
import cjkFriendly from 'markdown-it-cjk-friendly';
import { createHighlighter } from 'shiki';
import { cp, mkdir, rm } from 'node:fs/promises';
import * as path from 'node:path';

const HERE = import.meta.dir,
  ROOT = path.join(HERE, '..'),
  DEV = !!process.env.DEV;
const SRC = path.join(ROOT, 'docs'),
  OUT = path.join(ROOT, DEV ? '.dev' : 'dist');
const SITE = 'https://ohah.github.io';
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slug = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
const REPO: Record<string, string> = { 'chrome-remote-devtools': 'crd', zntc: 'zts' };
// 프로젝트 이름은 docs/monthly-opensource/_meta.json에서 채운다
const NAME: Record<string, string> = {};

// ── 마크다운 ─────────────────────────────────────────
const hl = await createHighlighter({
  themes: ['github-light', 'github-dark'],
  langs: [
    'ts',
    'tsx',
    'js',
    'jsx',
    'json',
    'rust',
    'bash',
    'zig',
    'yaml',
    'html',
    'cpp',
    'toml',
    'ruby',
    'md',
    'mdx',
    'groovy',
    'css',
    'swift',
  ],
});
const langs = new Set(hl.getLoadedLanguages());
const mk = (html: boolean) => {
  const md = new MarkdownIt({ html, linkify: true, typographer: false });
  md.use(cjkFriendly); // **용량(capacity)**만 처럼 기호 뒤에 조사가 붙어도 굵게
  md.linkify.set({ fuzzyLink: false, fuzzyEmail: false, fuzzyIP: false }); // https://로 적은 주소만
  md.renderer.rules.fence = (t, i) => {
    const [lang = '', ...rest] = t[i].info.trim().split(/\s+/);
    const code = t[i].content.replace(/\n$/, '');
    if (lang === 'mermaid')
      return (
        '<figure class="diagram"><div class="diagram-scroll"><pre class="mermaid">' +
        esc(
          code.replace(/^%%\{init.*\n/m, '').replace(/^\s*(style|linkStyle|classDef) .*$/gm, '')
        ) +
        '</pre></div><button type="button" class="zoom">크게 보기</button></figure>'
      );
    const title = rest.join(' ').match(/title="([^"]+)"/)?.[1];
    const body = langs.has(lang)
      ? hl.codeToHtml(code, {
          lang,
          themes: { light: 'github-light', dark: 'github-dark' },
          defaultColor: false,
        })
      : '<pre class="plain"><code>' + esc(code) + '</code></pre>';
    return (
      '<div class="code">' +
      (title ? '<div class="code-title">' + esc(title) + '</div>' : '') +
      body +
      '</div>'
    );
  };
  md.core.ruler.push('site', (st) => {
    const T = st.tokens;
    let head: string[] = [],
      col = 0;
    const seen = new Map<string, number>();
    T.forEach((t, i) => {
      if (t.type === 'heading_open') {
        // 배지(날짜·버전)는 제목 주소에 넣지 않는다
        const text = T[i + 1].content
          .replace(/\s*<span class="badge[^>]*>.*?<\/span>/g, '')
          .replace(/<[^>]+>/g, '')
          .replace(/\\/g, '')
          .split('`')
          .map((s, k) => (k % 2 ? s : s.replace(/(^|\W)__(.+?)__(?!\w)/g, '$1$2')))
          .join('`');
        let id = slug(text);
        const n = seen.get(id) ?? 0;
        seen.set(id, n + 1);
        if (n) id += '-' + n;
        t.attrSet('id', id);
      }
      if (t.type === 'table_open') {
        head = [];
      }
      if (t.type === 'tr_open') col = 0;
      if (t.type === 'th_open') head.push(T[i + 1].content);
      if (t.type === 'td_open') t.attrSet('data-label', head[col++] ?? '');
      if (t.type === 'inline')
        t.children?.forEach((c, j, a) => {
          if (c.type !== 'link_open') return;
          const h = String(c.attrGet('href') ?? '');
          if (/^https?:/.test(h)) {
            if (/^#\d+$|^[0-9a-f]{7,10}$/.test(a[j + 1]?.content ?? '')) c.attrJoin('class', 'ref');
          } else c.attrSet('href', h.replace(/\.mdx?(?=#|$)/, ''));
        });
    });
  });
  md.renderer.rules.table_open = () => '<div class="table"><table>\n';
  md.renderer.rules.table_close = () => '</table></div>\n';
  return md;
};
const mdPlain = mk(false),
  mdHtml = mk(true);
const tree = (items: any[]): string =>
  '<ul>' +
  [...items]
    .sort((a, b) =>
      a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1
    )
    .map((f) => {
      const c = f.comment ? ' <i>' + esc(f.comment) + '</i>' : '';
      return (
        '<li>' +
        (f.children?.length
          ? '<details open><summary>' +
            esc(f.name) +
            '/' +
            c +
            '</summary>' +
            tree(f.children) +
            '</details>'
          : '<span>' + esc(f.name) + c + '</span>') +
        '</li>'
      );
    })
    .join('') +
  '</ul>';
const evalProp = (src: string) => new Function('return (' + src + ')')(); // 직접 쓴 글의 JSX props만 대상

// 글이 import한 그림·영상은 원래 폴더 모양 그대로 내보낸다: 원본 경로 → 주소
const assets = new Map<string, string>();
const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

async function render(raw: string, isMdx: boolean, dir: string): Promise<string> {
  const slots: string[] = [];
  const hold = (h: string) => {
    slots.push(h);
    return '\n\n@@S' + (slots.length - 1) + '@@\n\n';
  };
  const parts = raw.split(/(^(```+)[^\n]*\n[\s\S]*?^\2[ \t]*$)/m); // [text, fence, ticks, text…]
  let text = '';
  const media: Record<string, string> = {};
  for (let i = 0; i < parts.length; i += 3) {
    let s = parts[i];
    if (isMdx) {
      s = s
        .replace(
          /^import (\w+) from ['"](\.[^'"]+\.(?:png|jpe?g|gif|webp|svg|mp4|webm))['"];?$/gm,
          (_, n, p) => {
            const f = path.join(dir, p);
            assets.set(f, '/' + path.relative(SRC, f));
            media[n] = assets.get(f)!;
            return '';
          }
        )
        .replace(/(\s\w+)=\{(\w+)\}/g, (all, a, n) => (media[n] ? a + '="' + media[n] + '"' : all))
        .replace(
          /\sstyle=\{(\{[^}]*\})\}/g,
          (_, o) =>
            ' style="' +
            Object.entries(evalProp(o))
              .map(([k, v]) => kebab(k) + ':' + v)
              .join(';') +
            '"'
        )
        .replace(/<video (?![^>]*preload)/g, '<video preload="metadata" ')
        .replace(/^import (?:[^'"\n]+ from )?['"][^'"\n]+['"];?$/gm, '')
        .replace(/<CommentFooter\s*\/>/g, '')
        .replace(/<Badge type="(\w+)">([\s\S]*?)<\/Badge>/g, '<span class="badge $1">$2</span>')
        .replace(
          /<Comment note="([^"]*)">([\s\S]*?)<\/Comment>/g,
          '<span class="note" tabindex="0">$2<span class="note-body" role="note">$1</span></span>'
        )
        .replace(/<FolderTree([\s\S]*?)\n\/>/g, (_, p) => {
          const it = p.match(/items=\{(\[[\s\S]*\])\}/);
          const r = p.match(/rootName="([^"]*)"/);
          return hold(
            '<div class="tree"><b>' + esc(r?.[1] ?? '') + '/</b>' + tree(evalProp(it[1])) + '</div>'
          );
        })
        .replace(/<CliLayout([\s\S]*?)\n\/>/g, (_, p) => {
          const q = evalProp(p.match(/questions=\{(\[[\s\S]*\])\}/)[1]);
          return hold(
            '<div class="cli">' +
              q
                .map(
                  (x: any) =>
                    '<div><b>?</b> ' +
                    esc(x.question) +
                    (x.comment ? ' <i>' + esc(x.comment) + '</i>' : '') +
                    (x.options ?? [])
                      .map(
                        (o: any) =>
                          '<div class="opt">' + (o.selected ? '◉ ' : '◯ ') + esc(o.label) + '</div>'
                      )
                      .join('') +
                    '</div>'
                )
                .join('') +
              '</div>'
          );
        });
    }
    text += s + (parts[i + 1] ?? '');
  }
  const KO: Record<string, string> = {
    info: '참고',
    tip: '팁',
    warning: '주의',
    danger: '중요',
    details: '자세히',
  };
  const boxes: [string, string, string][] = [];
  text = text.replace(
    /^:::[ \t]*(info|tip|warning|danger|details)[ \t]*([^\n]*)\n([\s\S]*?)^:::[ \t]*$/gm,
    (_, k, t, b) => {
      boxes.push([k, t.trim() || KO[k], b]);
      return '\n\n@@B' + (boxes.length - 1) + '@@\n\n';
    }
  );
  const md = isMdx ? mdHtml : mdPlain;
  let html = md.render(text);
  html = html.replace(/<p>@@B(\d+)@@<\/p>/g, (_, i) => {
    const [k, t, b] = boxes[+i];
    const inner = md.render(b);
    return k === 'details'
      ? '<details class="box"><summary>' + esc(t) + '</summary>' + inner + '</details>'
      : '<aside class="box ' + k + '"><strong>' + esc(t) + '</strong>' + inner + '</aside>';
  });
  // GitHub식 알림: > [!NOTE]
  const ALERT: Record<string, [string, string]> = {
    NOTE: ['info', '참고'],
    TIP: ['tip', '팁'],
    IMPORTANT: ['info', '중요'],
    WARNING: ['warning', '주의'],
    CAUTION: ['danger', '주의'],
  };
  html = html.replace(
    /<blockquote>\s*<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(<\/p>)?([\s\S]*?)<\/blockquote>/g,
    (_, k, closed, rest) =>
      '<aside class="box ' +
      ALERT[k][0] +
      '"><strong>' +
      ALERT[k][1] +
      '</strong>' +
      (closed ? '' : '<p>') +
      rest +
      '</aside>'
  );
  html = html.replace(/<p>@@S(\d+)@@<\/p>/g, (_, i) => slots[+i]);
  // 제목 끝의 (10/10 ~ 10/12)·배지는 작은 날짜로 내린다
  html = html.replace(
    /(<h[2-4][^>]*>)([\s\S]*?)\s*\((\d{1,2}\/\d{1,2}[^()]*)\)(<\/h[2-4]>)/g,
    '$1$2 <small>$3</small>$4'
  );
  // 이미지 옆에 같은 이름의 .json이 있으면 라벨 달린 3D 그림으로 승격
  for (const m of html.matchAll(
    /<p><img src="(\/scenes\/([\w-]+)\.webp)" alt="([^"]*)"\s*\/?><\/p>/g
  )) {
    const s = await Bun.file(HERE + '/scenes/' + m[2] + '.json').json();
    html = html.replace(
      m[0],
      () =>
        '<figure class="scene"><div class="stage" data-model="/scenes/' +
        m[2] +
        '.glb"><img src="' +
        m[1] +
        '" width="' +
        s.w +
        '" height="' +
        s.h +
        '" alt="' +
        m[3] +
        '" loading="lazy">' +
        s.labels
          .map(
            (l: any, i: number) =>
              '<span class="pin" style="left:' +
              l.x * 100 +
              '%;top:' +
              l.y * 100 +
              '%">' +
              (i + 1) +
              '</span>'
          )
          .join('') +
        '</div><ol>' +
        s.labels
          .map(
            (l: any) =>
              '<li style="--y:' +
              l.y * 100 +
              '%"><b>' +
              esc(l.name) +
              '</b><span>' +
              esc(l.text) +
              '</span></li>'
          )
          .join('') +
        '</ol><figcaption>' +
        m[3] +
        ' <button type="button" class="spin">3D로 돌려 보기</button></figcaption></figure>'
    );
  }
  return html;
}

// ── 글 모으기 ────────────────────────────────────────
type Page = {
  file: string;
  url: string;
  section: string;
  project?: string;
  title: string;
  label?: string;
  date?: string;
  html: string;
  excerpt: string;
  raw: string;
  order: number;
};
const pages: Page[] = [];
const metas = new Map<string, any[]>();
for await (const f of new Bun.Glob('**/_meta.json').scan(SRC))
  metas.set(path.dirname(f), await Bun.file(path.join(SRC, f)).json());
for (const m of metas.get('monthly-opensource') ?? [])
  if (m.type === 'dir') NAME[m.name] = m.label.replace(/\s*\(.*\)$/, '');
for await (const f of new Bun.Glob('**/*.{md,mdx}').scan(SRC)) {
  if (/^(public|guide)\//.test(f) || f === 'index.mdx') continue;
  const raw = await Bun.file(path.join(SRC, f)).text();
  const fm = raw.match(/^---\n([\s\S]*?)\n---\n/);
  const meta: Record<string, string> = {};
  fm?.[1].split('\n').forEach((l) => {
    const m = l.match(/^(\w+):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
  let body = fm ? raw.slice(fm[0].length) : raw;
  const h1 = body.match(/^# (.+)$/m);
  if (h1) body = body.replace(h1[0], '');
  const id = f.replace(/\.mdx?$/, ''),
    parts = id.split('/'),
    base = parts.at(-1)!;
  const dirMeta = metas.get(path.dirname(f)) ?? [];
  const order = dirMeta.findIndex((m) => m.name === base);
  const html = await render(body, f.endsWith('.mdx'), path.dirname(path.join(SRC, f))).catch(
    (e: Error) => {
      console.error('docs/' + f + '\n' + e.message);
      process.exit(1);
    }
  );
  const paras = [...html.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) =>
    m[1].replace(/<[^>]+>/g, '').trim()
  );
  const sum =
    parts[0] === 'today-commit'
      ? html.match(/요약[^<]*<\/h2>\s*<p>([\s\S]*?)<\/p>/)?.[1]?.replace(/<[^>]+>/g, '')
      : undefined;
  pages.push({
    file: f,
    url: '/' + (base === 'index' ? parts.slice(0, -1).join('/') + '/' : id),
    section: parts[0],
    project: parts[0] === 'monthly-opensource' && parts.length === 3 ? parts[1] : undefined,
    title: (meta.title ?? h1?.[1] ?? base).replace(/<[^>]+>/g, ''),
    label: dirMeta[order]?.label,
    date: meta.date?.slice(0, 10),
    html,
    excerpt: (sum ?? (base === 'index' ? paras[0] : paras.find((p) => p.length > 40)) ?? '')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .slice(0, 220),
    raw,
    order,
  });
}

// ── 커밋 집계 (오늘의 커밋 글에서 바로) ───────────────
const days = pages
  .filter((p) => p.section === 'today-commit' && /\d{4}-\d\d-\d\d$/.test(p.url))
  .sort((a, b) => a.url.localeCompare(b.url))
  .map((p) => {
    const by: Record<string, number> = {};
    const seen = new Set<string>();
    for (const m of p.raw.matchAll(/github\.com\/([\w.-]+)\/([\w.-]+)\/commit\/([0-9a-f]+)/g)) {
      if (seen.has(m[3])) continue;
      seen.add(m[3]);
      by[m[2]] = (by[m[2]] ?? 0) + 1;
    }
    const prs = new Set(
      [...p.raw.matchAll(/github\.com\/([\w.-]+\/[\w.-]+\/pull\/\d+)/g)].map((m) => m[1])
    ).size;
    return {
      p,
      date: p.url.slice(-10),
      by,
      n: seen.size,
      what: seen.size || !prs ? seen.size + '개' : 'PR ' + prs + '개',
    };
  });
const total = days.reduce((a, d) => a + d.n, 0);
const T0 = Date.parse(days[0].date),
  wk = (d: string) => Math.floor((Date.parse(d) - T0) / 6048e5),
  WEEKS = wk(days.at(-1)!.date) + 1;
const grid: Record<string, number[]> = {};
for (const d of days)
  for (const [r, n] of Object.entries(d.by)) {
    const k = REPO[r] ?? r;
    if (!NAME[k]) continue;
    (grid[k] ??= Array(WEEKS).fill(0))[wk(d.date)] += n;
  }
const rowsAll = Object.keys(grid)
  .filter((k) => grid[k].reduce((a, b) => a + b, 0) > 60)
  .sort((a, b) => {
    const c = (k: string) => {
      const g = grid[k],
        s = g.reduce((x, y) => x + y, 0);
      return g.reduce((x, y, i) => x + y * i, 0) / s;
    };
    return c(a) - c(b);
  });

function city(from: number, rows: string[], cx: number, left: number, maxH: number, font: number) {
  const cy = cx * 0.577,
    RP = 1.55,
    n = WEEKS - from,
    u = 0.8,
    max = Math.max(...rows.flatMap((k) => grid[k].slice(from)));
  const Hh = (v: number) => 3 + Math.sqrt(v / max) * maxH,
    PH = rows.length * RP;
  const oy = n * cy + maxH + 8,
    X = (w: number, p: number) => +(left + (w + p) * cx).toFixed(1),
    Y = (w: number, p: number, h = 0) => +(oy + (p - w) * cy - h).toFixed(1);
  const pt = (...a: number[][]) => 'M' + a.map((q) => q.join(' ')).join('L') + 'Z';
  let out = '';
  rows.forEach((k, r) => {
    const p = r * RP,
      g =
        '<path class="lane" d="' +
        pt(
          [X(-0.2, p - 0.1), Y(-0.2, p - 0.1)],
          [X(n, p - 0.1), Y(n, p - 0.1)],
          [X(n, p + 1), Y(n, p + 1)],
          [X(-0.2, p + 1), Y(-0.2, p + 1)]
        ) +
        '"/>';
    const blocks: string[] = [];
    for (let w = n - 1; w >= 0; w--) {
      const v = grid[k][from + w];
      if (!v) continue;
      const h = Hh(v),
        hot = w >= n - 4 ? ' hot' : '';
      const A = [X(w, p), Y(w, p, h)],
        B = [X(w + u, p), Y(w + u, p, h)],
        C = [X(w + u, p + u), Y(w + u, p + u, h)],
        D = [X(w, p + u), Y(w, p + u, h)];
      const A0 = [A[0], Y(w, p)],
        C0 = [C[0], Y(w + u, p + u)],
        D0 = [D[0], Y(w, p + u)];
      blocks.push(
        '<path class="l' +
          hot +
          '" d="' +
          pt(A, D, D0, A0) +
          '"/><path class="r' +
          hot +
          '" d="' +
          pt(D, C, C0, D0) +
          '"/><path class="t' +
          hot +
          '" d="' +
          pt(A, B, C, D) +
          '"/>'
      );
    }
    const s = grid[k].reduce((a, b) => a + b, 0);
    out +=
      '<a href="/monthly-opensource/' +
      k +
      '/"><title>' +
      esc(NAME[k]) +
      ' — 커밋 ' +
      s.toLocaleString() +
      '개</title>' +
      g +
      blocks.join('') +
      '<text x="' +
      (X(-0.6, p + 0.5) - 4) +
      '" y="' +
      (Y(-0.6, p + 0.5) + font * 0.35) +
      '" text-anchor="end" font-size="' +
      font +
      '">' +
      esc(NAME[k]) +
      '</text></a>';
  });
  let months = '',
    last = '';
  for (let w = 0; w < n; w++) {
    const d = new Date(T0 + (from + w) * 6048e5).toISOString();
    const m = d.slice(0, 7);
    if (!last && new Date(T0 + (from + w + 3) * 6048e5).toISOString().slice(0, 7) !== m) continue;
    if (m !== last) {
      months +=
        '<text class="mo" font-size="' +
        font * 0.92 +
        '" x="' +
        X(w + 0.3, PH + 0.5) +
        '" y="' +
        (Y(w + 0.3, PH + 0.5) + font) +
        '">' +
        (d.slice(5, 7) === '01' || !last ? d.slice(2, 4) + '년 ' : '') +
        +d.slice(5, 7) +
        '월</text>';
      last = m;
    }
  }
  const W = Math.ceil(X(n, PH) + 34),
    H = Math.ceil(oy + PH * cy + font * 2.4);
  return (
    '<svg viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" role="img" aria-label="프로젝트별 주간 커밋 수를 쌓은 도시 그림">' +
    out +
    months +
    '</svg>'
  );
}
const recentRows = rowsAll.filter((k) => grid[k].slice(-10).some(Boolean));

const mdUrl = (p: Page) => (p.url.endsWith('/') ? p.url + 'index' : p.url) + '.md';

// ── 템플릿 ───────────────────────────────────────────
const NAV = [
  ['/monthly-opensource/', '월간 오픈소스'],
  ['/reviews/', '리뷰'],
  ['/today-commit/', '오늘의 커밋'],
];
const layout = (o: { url: string; title: string; desc?: string; body: string; cls?: string }) =>
  '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
  esc(o.title) +
  '</title><meta name="description" content="' +
  esc(o.desc ?? '') +
  '"><meta property="og:type" content="website"><meta property="og:image" content="' +
  SITE +
  '/og.png"><meta name="twitter:card" content="summary_large_image"><meta property="og:title" content="' +
  esc(o.title) +
  '"><meta property="og:description" content="' +
  esc(o.desc ?? '') +
  '"><link rel="canonical" href="' +
  SITE +
  o.url +
  '"><link rel="icon" href="/logo.png"><link rel="alternate" type="application/rss+xml" href="/rss.xml"><script>document.documentElement.dataset.theme=localStorage.theme||(matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light")</script><link rel="stylesheet" href="/assets/fonts/pretendard.css"><link rel="stylesheet" href="/assets/fonts/gasoek.css"><link rel="stylesheet" href="/assets/fonts/mono.css"><link rel="stylesheet" href="/assets/style.css"><script type="module" src="/assets/app.js"></script></head><body class="' +
  (o.cls ?? '') +
  '"><a class="skip" href="#main">본문으로 건너뛰기</a><header class="top"><a class="brand" href="/"><img src="/ohah.webp" alt="" width="30" height="40">ohah</a><nav aria-label="주 메뉴">' +
  NAV.map(
    ([h, t]) =>
      '<a href="' + h + '"' + (o.url.startsWith(h) ? ' aria-current="page"' : '') + '>' + t + '</a>'
  ).join('') +
  '</nav><button type="button" class="ico" id="search" aria-label="검색"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg></button><button type="button" class="ico" id="theme" aria-label="밝기 전환"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" class="fill"/></svg></button></header><main id="main">' +
  o.body +
  '</main><footer class="foot"><a href="https://github.com/ohah">GitHub</a><a href="/rss.xml">RSS</a></footer><dialog id="dlg"></dialog>' +
  (DEV ? '<script src="/__dev.js"></script>' : '') +
  '</body></html>';
const put = async (url: string, html: string) => {
  const f = path.join(OUT, url.endsWith('/') ? url + 'index.html' : url + '.html');
  await mkdir(path.dirname(f), { recursive: true });
  await Bun.write(f, html);
};
const fmt = (d?: string) => (d ? d.replace(/-/g, '. ') : '');
const strip = (t: string) =>
  t.replace(/^\d+(-\d+)?\.\s*/, '').replace(/\s*\(\d+\/\d+[^)]*\)\s*$/, '');
const spark = (k: string) => {
  const g = grid[k];
  if (!g) return '';
  const m = Math.max(...g);
  return (
    '<svg class="spark" viewBox="0 0 ' +
    WEEKS * 4 +
    ' 30" preserveAspectRatio="none" aria-hidden="true">' +
    g
      .map((v, i) =>
        v
          ? '<rect x="' +
            i * 4 +
            '" y="' +
            (30 - 2 - Math.sqrt(v / m) * 28).toFixed(1) +
            '" width="3" height="' +
            (2 + Math.sqrt(v / m) * 28).toFixed(1) +
            '"/>'
          : ''
      )
      .join('') +
    '</svg>'
  );
};

if (!DEV) await rm(OUT, { recursive: true, force: true });
await mkdir(OUT + '/assets/fonts', { recursive: true });
await cp(path.join(SRC, 'public'), OUT, { recursive: true });
// _meta.json에 없는 글은 주소로는 열리지만 메뉴와 목록에는 넣지 않는다
const series = (k: string) =>
  pages.filter((p) => p.project === k && p.order >= 0).sort((a, b) => a.order - b.order);
const posts = pages
  .filter((p) => p.project && p.order >= 0 && p.date && !p.url.endsWith('/development'))
  .sort((a, b) => b.date!.localeCompare(a.date!) || b.order - a.order);
const projects = Object.keys(NAME)
  .filter((k) => series(k).length)
  .sort((a, b) =>
    (
      series(b)
        .map((p) => p.date ?? '')
        .sort()
        .at(-1) ?? ''
    ).localeCompare(
      series(a)
        .map((p) => p.date ?? '')
        .sort()
        .at(-1) ?? ''
    )
  );
const postLi = (p: Page) =>
  '<li><a href="' +
  p.url +
  '"><span class="meta"><b>' +
  esc(NAME[p.project!]) +
  '</b><time>' +
  fmt(p.date) +
  '</time></span><strong>' +
  esc(strip(p.title)) +
  '</strong><p>' +
  esc(p.excerpt) +
  '</p></a></li>';

const HALF = 26,
  half = rowsAll.filter((k) => grid[k].slice(-HALF).reduce((a, b) => a + b, 0) > 100);
const projectList =
  '<ul class="projects">' +
  projects
    .map(
      (k) =>
        '<li><a href="/monthly-opensource/' +
        k +
        '/"><strong>' +
        esc(NAME[k]) +
        '</strong><span>' +
        esc(
          metas
            .get('monthly-opensource')!
            .find((m) => m.name === k)
            ?.label.match(/\((?:구 ZTS · )?(.+)\)/)?.[1] ?? ''
        ) +
        '</span>' +
        spark(k) +
        '<em>글 ' +
        series(k).length +
        '편</em></a></li>'
    )
    .join('') +
  '</ul>';
// 홈은 프로젝트마다 가장 새 글 하나씩, 네 편만
const latest = posts
  .filter((p, i) => posts.findIndex((q) => q.project === p.project) === i)
  .slice(0, 4);
await put(
  '/',
  layout({
    url: '/',
    title: 'ohah',
    desc: '프런트엔드에 초점을 맞춘 개발자 블로그입니다.',
    cls: 'home',
    body:
      '<section class="hero"><div class="say"><img class="me" src="/ohah.webp" alt="왕관을 쓰고 노트북을 든 오아 캐릭터" width="360" height="482"><h1>매일 짓고,<br>매일 적습니다</h1><p>프런트엔드에 초점을 맞춘<br>개발자 오아의 블로그입니다.</p></div><figure class="skyline"><div class="city wide">' +
      city(WEEKS - HALF, half, 20, 84, 104, 15) +
      '</div><div class="city narrow">' +
      city(WEEKS - 10, recentRows, 20, 84, 96, 17) +
      '</div><figcaption>최근 <span class="w">반년</span><span class="n">10주</span>의 주간 커밋, 금색은 최근 4주 (높이는 제곱근 비율)</figcaption></figure></section>' +
      '<section class="block"><h2>최근 글</h2><ul class="recent">' +
      latest
        .map(
          (p) =>
            '<li><a href="' +
            p.url +
            '"><b>' +
            esc(NAME[p.project!]) +
            '</b><strong>' +
            esc(strip(p.title)) +
            '</strong><time>' +
            fmt(p.date) +
            '</time></a></li>'
        )
        .join('') +
      '</ul><p class="more"><a href="/monthly-opensource/">프로젝트와 글 모두 보기</a></p></section>',
  })
);

const MENU =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>';
const cats = (metas.get('monthly-opensource') ?? [])
  .filter((m) => m.type === 'dir')
  .map((m) => m.name as string);
const sideWrap = (title: string, inner: string) =>
  '<nav class="side" id="side" popover aria-label="' +
  title +
  '"><button type="button" class="ico close" popovertarget="side" popovertargetaction="hide" aria-label="닫기"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
  inner +
  '</nav>';
const at = (u: string, url: string) => (u === url ? ' aria-current="page"' : '');
const sideProjects = (url: string, open?: string) =>
  sideWrap(
    '카테고리',
    '<a class="root" href="/monthly-opensource/"' +
      at('/monthly-opensource/', url) +
      '>월간 오픈소스</a>' +
      cats
        .map(
          (k) =>
            '<details' +
            (k === open ? ' open' : '') +
            '><summary>' +
            esc(NAME[k]) +
            '</summary><ul>' +
            series(k)
              .map(
                (p) =>
                  '<li><a href="' +
                  p.url +
                  '"' +
                  at(p.url, url) +
                  '><span>' +
                  esc(p.label ?? p.title) +
                  '</span>' +
                  (p.date && !p.url.endsWith('/development')
                    ? '<time>' + p.date.slice(2).replace(/-/g, '.') + '</time>'
                    : '') +
                  '</a></li>'
              )
              .join('') +
            '</ul></details>'
        )
        .join('')
  );
const months = [...new Set(days.map((d) => d.date.slice(0, 7)))].reverse();
const sideDays = (url: string) =>
  sideWrap(
    '날짜',
    '<a class="root" href="/today-commit/">오늘의 커밋</a>' +
      months
        .map(
          (m) =>
            '<details' +
            (url.includes(m) ? ' open' : '') +
            '><summary>' +
            +m.slice(0, 4) +
            '년 ' +
            +m.slice(5) +
            '월</summary><ul>' +
            days
              .filter((d) => d.date.startsWith(m))
              .reverse()
              .map(
                (d) =>
                  '<li><a href="' +
                  d.p.url +
                  '"' +
                  at(d.p.url, url) +
                  '><span>' +
                  +d.date.slice(5, 7) +
                  '월 ' +
                  +d.date.slice(8) +
                  '일</span><time>' +
                  d.what +
                  '</time></a></li>'
              )
              .join('') +
            '</ul></details>'
        )
        .join('')
  );
const bar = (menu: string, toc: string) =>
  '<div class="bar">' +
  (menu
    ? '<button type="button" class="cat" popovertarget="side">' +
      MENU +
      '<span>' +
      esc(menu) +
      '</span></button>'
    : '') +
  (toc ? '<details class="toc-m"><summary>목차</summary><ol>' + toc + '</ol></details>' : '') +
  '</div>';

for (const k of projects)
  await put(
    '/monthly-opensource/' + k + '/',
    layout({
      url: '/monthly-opensource/' + k + '/',
      title: NAME[k] + ' - ohah',
      cls: 'read',
      body:
        bar(NAME[k], '') +
        '<div class="cols list">' +
        sideProjects('', k) +
        '<div class="listing"><h1>' +
        esc(NAME[k]) +
        '</h1>' +
        spark(k) +
        '<ul class="posts">' +
        series(k).map(postLi).join('') +
        '</ul></div></div>',
    })
  );

for (const p of pages) {
  // 큰 제목이 둘 이하인 글(월간 타임라인 등)은 작은 제목까지 목차에 넣는다
  const heads = [...p.html.matchAll(/<h([23]) id="([^"]+)">([\s\S]*?)<\/h\1>/g)];
  const deep = heads.filter((m) => m[1] === '2').length <= 2;
  const toc = heads
    .filter((m) => m[1] === '2' || deep)
    .map(
      (m) =>
        '<li' +
        (m[1] === '3' ? ' class="sub"' : '') +
        '><a href="#' +
        m[2] +
        '">' +
        m[3].replace(/<small>.*?<\/small>/g, '').replace(/<[^>]+>/g, '') +
        '</a></li>'
    )
    .join('');
  let pre = '',
    post = '',
    body = p.html,
    title = strip(p.title);
  if (p.project && p.order >= 0) {
    const s = series(p.project),
      i = s.indexOf(p);
    post =
      '<nav class="pn" aria-label="시리즈 이동">' +
      (s[i - 1]
        ? '<a href="' +
          s[i - 1].url +
          '"><small>이전 글</small>' +
          esc(strip(s[i - 1].title)) +
          '</a>'
        : '<span></span>') +
      (s[i + 1]
        ? '<a href="' +
          s[i + 1].url +
          '"><small>다음 글</small>' +
          esc(strip(s[i + 1].title)) +
          '</a>'
        : '') +
      '</nav>';
  }
  const day = days.find((d) => d.p === p);
  if (day) {
    title = fmt(day.date);
    const e = Object.entries(day.by).sort((a, b) => b[1] - a[1]),
      i = days.indexOf(day);
    pre =
      '<div class="share" role="img" aria-label="저장소별 커밋 비율">' +
      e.map(([, n]) => '<span style="flex:' + n + '"></span>').join('') +
      '</div><ul class="share-key">' +
      e.map(([k, n]) => '<li>' + esc(k) + ' <b>' + n + '</b></li>').join('') +
      '</ul>';
    post =
      '<nav class="pn" aria-label="날짜 이동">' +
      (days[i - 1]
        ? '<a href="' +
          days[i - 1].p.url +
          '"><small>이전 날</small>' +
          fmt(days[i - 1].date) +
          '</a>'
        : '<span></span>') +
      (days[i + 1]
        ? '<a href="' +
          days[i + 1].p.url +
          '"><small>다음 날</small>' +
          fmt(days[i + 1].date) +
          '</a>'
        : '') +
      '</nav>';
    body = body.replace(
      /<blockquote>[\s\S]*?<\/blockquote>/,
      (q) =>
        '<details class="box"><summary>집계 기준</summary>' +
        q.replace(/<\/?blockquote>/g, '') +
        '</details>'
    );
  }
  if (p.url === '/today-commit/') {
    // 달력은 파일 목록에서 자동 생성 — index.md와 _meta.json을 손으로 맞출 필요가 없다
    const map = new Map(days.map((d) => [d.date, d])),
      months = [...new Set(days.map((d) => d.date.slice(0, 7)))].reverse(),
      mx = Math.max(...days.map((d) => d.n));
    body =
      '<p>하루하루의 커밋을 정리합니다. 색이 뚜렷할수록 커밋이 많은 날입니다.</p><div class="cal">' +
      months
        .map((m) => {
          const [y, mo] = m.split('-').map(Number),
            first = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay(),
            len = new Date(Date.UTC(y, mo, 0)).getUTCDate();
          const sum = days.filter((d) => d.date.startsWith(m)).reduce((a, d) => a + d.n, 0);
          return (
            '<section><h2 id="' +
            m +
            '">' +
            y +
            '년 ' +
            mo +
            '월 <small>' +
            sum.toLocaleString() +
            '개</small></h2><div class="days">' +
            '<i></i>'.repeat(first) +
            Array.from({ length: len }, (_, i) => {
              const dt = m + '-' + String(i + 1).padStart(2, '0'),
                d = map.get(dt);
              return d
                ? '<a href="' +
                    d.p.url +
                    '" title="' +
                    dt +
                    ' · ' +
                    (d.n ? '커밋 ' : '') +
                    d.what +
                    '" data-l="' +
                    Math.min(4, 1 + Math.floor(Math.sqrt(d.n / mx) * 5)) +
                    '" aria-label="' +
                    mo +
                    '월 ' +
                    (i + 1) +
                    '일, ' +
                    (d.n ? '커밋 ' : '') +
                    d.what +
                    '"><b>' +
                    (i + 1) +
                    '</b><small>' +
                    d.what.replace('개', '') +
                    '</small></a>'
                : '<span>' + (i + 1) + '</span>';
            }).join('') +
            '</div></section>'
          );
        })
        .join('') +
      '</div>';
  }
  if (p.url === '/monthly-opensource/') body = projectList + body;
  const showToc = toc && p.url !== '/today-commit/';
  const wide = p.url === '/today-commit/',
    side =
      p.section === 'monthly-opensource'
        ? sideProjects(p.url, p.project)
        : day
          ? sideDays(p.url)
          : '';
  const menu = p.project ? NAME[p.project] : day ? '날짜 목록' : side ? '카테고리' : '';
  await put(
    p.url,
    layout({
      url: p.url,
      title: title + ' - ohah',
      desc: p.excerpt,
      cls: 'read' + (wide ? ' wide' : ''),
      body:
        (menu || showToc ? bar(menu, showToc ? toc : '') : '') +
        '<div class="cols' +
        (side ? '' : ' noside') +
        '">' +
        side +
        '<article data-pagefind-body><header>' +
        (p.project
          ? '<a class="crumb" href="/monthly-opensource/' +
            p.project +
            '/" data-pagefind-ignore>' +
            esc(NAME[p.project]) +
            '</a>'
          : '') +
        '<h1>' +
        esc(title) +
        '</h1>' +
        '<p class="info" data-pagefind-ignore>' +
        (p.project && p.date ? '<time>' + fmt(p.date) + '</time>' : '') +
        (wide
          ? ''
          : '<button type="button" class="copy" data-md="' + mdUrl(p) + '">원문 복사</button>') +
        '</p></header>' +
        pre +
        '<div class="prose">' +
        body +
        '</div>' +
        post +
        '</article>' +
        (showToc ? '<aside class="toc"><b>목차</b><ol>' + toc + '</ol></aside>' : '') +
        '</div>',
    })
  );
}
await Bun.write(
  OUT + '/404.html',
  layout({
    url: '/404',
    title: '없는 페이지 - ohah',
    body: '<div class="listing"><h1>없는 페이지입니다</h1><p><a href="/">처음으로 돌아가기</a></p></div>',
  })
);
await Bun.write(
  OUT + '/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    pages.map((p) => '<url><loc>' + SITE + p.url + '</loc></url>').join('') +
    '</urlset>'
);
await Bun.write(
  OUT + '/rss.xml',
  '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>ohah</title><link>' +
    SITE +
    '</link><description>개발자 오아의 블로그</description>' +
    posts
      .slice(0, 30)
      .map(
        (p) =>
          '<item><title>' +
          esc(NAME[p.project!] + ' — ' + strip(p.title)) +
          '</title><link>' +
          SITE +
          p.url +
          '</link><guid>' +
          SITE +
          p.url +
          '</guid><pubDate>' +
          new Date(p.date!).toUTCString() +
          '</pubDate><description>' +
          esc(p.excerpt) +
          '</description></item>'
      )
      .join('') +
    '</channel></rss>'
);

// 글별 원문(.md)과 llms.txt
const plain = (p: Page) =>
  '# ' +
  p.title +
  '\n\n' +
  (p.url === '/today-commit/'
    ? [...days]
        .reverse()
        .map((d) => '- [' + d.date + '](' + d.date + '.md) ' + d.what)
        .join('\n')
    : p.raw
        .replace(/^---\n[\s\S]*?\n---\n/, '')
        .replace(/^# .*$/m, '')
        .replace(/^import .* from ['"].*$/gm, '')
        .trim()) +
  '\n';
const day0 = (p: Page) => /\d{4}-\d\d-\d\d$/.test(p.url);
const ordered = [...pages].sort(
  (a, b) =>
    a.section.localeCompare(b.section) ||
    (a.project ?? '').localeCompare(b.project ?? '') ||
    (day0(b) && day0(a) ? b.url.localeCompare(a.url) : a.order - b.order)
);
for (const p of pages) await Bun.write(path.join(OUT, mdUrl(p)), plain(p));
await Bun.write(
  OUT + '/llms.txt',
  '# ohah\n\n' +
    NAV.map(
      ([h, t]) =>
        '## ' +
        t +
        '\n\n' +
        ordered
          .filter((p) => p.url.startsWith(h))
          .map(
            (p) =>
              '- [' +
              p.title +
              '](' +
              mdUrl(p) +
              ')' +
              (p.excerpt ? ': ' + p.excerpt.replace(/\s+/g, ' ') : '')
          )
          .join('\n')
    ).join('\n\n') +
    '\n'
);
await Bun.write(
  OUT + '/llms-full.txt',
  ordered.map((p) => '---\nurl: ' + mdUrl(p) + '\n---\n\n' + plain(p)).join('\n')
);

const nm = ROOT + '/node_modules/';
await Bun.write(
  OUT + '/assets/fonts/pretendard.css',
  Bun.file(nm + 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css')
);
await cp(
  nm + 'pretendard/dist/web/variable/woff2-dynamic-subset',
  OUT + '/assets/fonts/woff2-dynamic-subset',
  { recursive: true }
);
await Bun.write(
  OUT + '/assets/fonts/gasoek.css',
  Bun.file(nm + '@fontsource/gasoek-one/index.css')
);
await cp(nm + '@fontsource/gasoek-one/files', OUT + '/assets/fonts/files', { recursive: true });
await Bun.write(
  OUT + '/assets/fonts/mono.css',
  Bun.file(nm + '@fontsource-variable/jetbrains-mono/index.css')
);
await cp(nm + '@fontsource-variable/jetbrains-mono/files', OUT + '/assets/fonts/files', {
  recursive: true,
});
await cp(nm + 'mermaid/dist/mermaid.min.js', OUT + '/assets/mermaid.js');
await cp(nm + '@google/model-viewer/dist/model-viewer.min.js', OUT + '/assets/model-viewer.js');
await cp(nm + 'three/examples/jsm/libs/draco/gltf', OUT + '/assets/draco', { recursive: true });
await cp(HERE + '/style.css', OUT + '/assets/style.css');
await cp(HERE + '/app.js', OUT + '/assets/app.js');
for (const f of new Bun.Glob('*.{webp,glb}').scanSync(HERE + '/scenes'))
  await Bun.write(OUT + '/scenes/' + f, Bun.file(HERE + '/scenes/' + f));
for (const [from, to] of assets) await Bun.write(OUT + to, Bun.file(from));
await cp(HERE + '/ohah.webp', OUT + '/ohah.webp');
await cp(HERE + '/og.png', OUT + '/og.png');
await cp(HERE + '/angry-ohah.webp', OUT + '/angry-ohah.webp');
console.log(
  '페이지 ' +
    pages.length +
    '개, 커밋 ' +
    total.toLocaleString() +
    '개, ' +
    (performance.now() / 1000).toFixed(1) +
    '초'
);
