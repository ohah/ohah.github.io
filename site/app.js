const $ = (s, r = document) => r.querySelector(s),
  root = document.documentElement,
  dlg = $('#dlg');
$('#theme').onclick = () => {
  localStorage.theme = root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  if ($('.mermaid')) location.reload();
};
dlg.onclick = (e) => {
  if (e.target === dlg) dlg.close();
};
const load = (src) =>
  new Promise((ok, no) =>
    document.head.append(
      Object.assign(document.createElement('script'), { src, onload: ok, onerror: no })
    )
  );
const search = async () => {
  if (!$('.pagefind-ui', dlg)) {
    dlg.className = '';
    dlg.innerHTML = '<div id="pf"></div>';
    document.head.append(
      Object.assign(document.createElement('link'), {
        rel: 'stylesheet',
        href: '/pagefind/pagefind-ui.css',
      })
    );
    await load('/pagefind/pagefind-ui.js');
    new PagefindUI({
      element: '#pf',
      showImages: false,
      showSubResults: true,
      translations: {
        placeholder: '글 검색',
        zero_results: '[SEARCH_TERM]에 맞는 글이 없습니다',
        many_results: '[SEARCH_TERM] 검색 결과 [COUNT]개',
        one_result: '[SEARCH_TERM] 검색 결과 1개',
        searching: '찾는 중',
        clear_search: '지우기',
        load_more: '더 보기',
      },
    });
  }
  dlg.showModal();
  $('input', dlg)?.focus();
};
$('#search').onclick = search;
addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
    e.preventDefault();
    search();
  }
});
// 목차 위치 표시
const links = new Map(
  [...document.querySelectorAll('.toc a')].map((a) => [decodeURIComponent(a.hash.slice(1)), a])
);
if (links.size) {
  const hs = [...links.keys()].map((id) => document.getElementById(id)).filter(Boolean);
  const on = () => {
    let cur = hs[0];
    for (const h of hs) if (h.getBoundingClientRect().top < 140) cur = h;
    links.forEach((a, id) => a.classList.toggle('on', id === cur.id));
  };
  addEventListener('scroll', on, { passive: true });
  on();
}
// 카테고리 메뉴에서 지금 글이 보이게 맞춘다
const side = $('#side'),
  here = side && $('a[aria-current]', side);
const center = () => {
  if (here)
    side.scrollTop +=
      here.getBoundingClientRect().top - side.getBoundingClientRect().top - side.clientHeight / 3;
};
center();
side?.addEventListener('toggle', (e) => {
  if (e.target === side && e.newState === 'open') center();
});
$('.toc-m')?.addEventListener('click', (e) => {
  if (e.target.closest('a')) e.currentTarget.open = false;
});
// 코드 복사
for (const box of document.querySelectorAll('.prose .code')) {
  const b = Object.assign(document.createElement('button'), {
    type: 'button',
    className: 'copy-code',
    textContent: '복사',
  });
  b.onclick = async () => {
    try {
      await navigator.clipboard.writeText($('pre', box).innerText);
      b.textContent = '복사했습니다';
    } catch {
      b.textContent = '실패';
    }
    setTimeout(() => (b.textContent = '복사'), 1500);
  };
  box.append(b);
}
// 원문(.md) 복사
const copy = $('.copy');
if (copy)
  copy.onclick = async () => {
    try {
      const text = fetch(copy.dataset.md).then((r) => (r.ok ? r.blob() : Promise.reject(r.status)));
      // 사파리는 누른 직후의 약속만 받아 주므로 받아 오기를 통째로 넘긴다
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': text.then((b) => new Blob([b], { type: 'text/plain' })),
        }),
      ]);
      copy.textContent = '복사했습니다';
    } catch {
      copy.textContent = '복사하지 못했습니다';
    }
    setTimeout(() => (copy.textContent = '원문 복사'), 2000);
  };
// 3D는 누를 때만 받는다
for (const b of document.querySelectorAll('.spin'))
  b.onclick = async () => {
    const fig = b.closest('.scene'),
      st = $('.stage', fig),
      old = $('model-viewer', st);
    if (old) {
      old.remove();
      fig.classList.remove('live');
      b.textContent = '3D로 돌려 보기';
      return;
    }
    b.textContent = '불러오는 중';
    b.disabled = true;
    try {
      const { ModelViewerElement } = await import('/assets/model-viewer.js');
      ModelViewerElement.dracoDecoderLocation = '/assets/draco/';
      const m = document.createElement('model-viewer');
      Object.entries({
        src: st.dataset.model,
        'camera-controls': '',
        'camera-orbit': '-36deg 61deg auto',
        'field-of-view': '18deg',
        'min-field-of-view': '8deg',
        'shadow-intensity': '.7',
        exposure: '1.05',
        'touch-action': 'pan-y',
        'interaction-prompt': 'none',
        alt: $('img', st).alt,
      }).forEach(([k, v]) => m.setAttribute(k, v));
      m.addEventListener(
        'load',
        () => {
          fig.classList.add('live');
          b.textContent = '그림으로 돌아가기';
          b.disabled = false;
        },
        { once: true }
      );
      m.addEventListener(
        'error',
        () => {
          m.remove();
          b.textContent = '3D를 불러오지 못했습니다';
        },
        { once: true }
      );
      st.append(m);
    } catch {
      b.textContent = '3D를 불러오지 못했습니다';
    }
  };
// 다이어그램이 있는 글에서만 Mermaid를 받는다
if ($('.mermaid')) {
  await load('/assets/mermaid.js');
  await document.fonts.ready;
  const v = (n) => getComputedStyle(root).getPropertyValue(n).trim();
  mermaid.initialize({
    startOnLoad: false,
    theme: 'base',
    flowchart: { useMaxWidth: false, padding: 14 },
    themeVariables: {
      fontFamily: v('--body'),
      fontSize: '15px',
      primaryColor: v('--mark'),
      primaryBorderColor: v('--teal-2'),
      primaryTextColor: v('--ink'),
      lineColor: v('--soft'),
      clusterBkg: v('--bg'),
      clusterBorder: v('--line'),
      edgeLabelBackground: v('--sheet'),
      tertiaryColor: v('--bg'),
    },
  });
  if (innerWidth < 640)
    for (const m of document.querySelectorAll('.mermaid'))
      m.textContent = m.textContent
        .replace(/\bdirection (LR|RL)\b/g, 'direction TB')
        .replace(/^(\s*(?:graph|flowchart)) (LR|RL)\b/m, '$1 TB');
  await mermaid.run();
  for (const s of document.querySelectorAll('.diagram-scroll')) {
    const svg = $('svg', s);
    const room = s.clientWidth - 24;
    // 조금 넘치면 폭에 맞춰 줄이고, 글자가 작아질 만큼 넓으면 옆으로 밀어서 본다
    if (svg && svg.viewBox.baseVal.width > room && room / svg.viewBox.baseVal.width > 0.68) {
      s.style.paddingInline = '12px';
      Object.assign(svg.style, { width: '100%', maxWidth: '100%', height: 'auto' });
    }
    s.scrollLeft = (s.scrollWidth - s.clientWidth) / 2;
  }
  for (const z of document.querySelectorAll('.zoom'))
    z.onclick = () => {
      dlg.className = 'full';
      dlg.innerHTML = $('svg', z.parentElement).outerHTML;
      dlg.showModal();
    };
}
