# Spinon: HTML과 CSS가 스타일, 레이아웃을 거쳐 GPU 화면이 된다.
# 순서는 spinon docs/architecture.md의 spinon-style(Stylo) → spinon-layout(Taffy) → 장면 → GPU를 따른다
from _kit import *

Z = stack('source', 'style', 'layout', 'screen')
# 머리글, 왼쪽 칸, 오른쪽 칸: 스타일 단계부터 화면까지 같은 색과 자리
PARTS = [(0, .52, 2.3, .5, GOLD), (-.62, -.35, 1.06, .9, TEAL_L), (.62, -.35, 1.06, .9, LIME)]

# 1. HTML과 CSS
z = Z['source'] + .13
box(-.8, .1, z, 1.5, 1.9, .1, KEY, .04)
lines(-.8, .1, z + .065, 1.05, INK, .3, (.5, 1, .7), .09)
box(.95, .1, z, 1.3, 1.9, .1, LIME, .04)
lines(.95, .1, z + .065, .85, INK, .3, (1, .6, .85), .09)

# 2. 스타일: 문서 나무의 가지마다 색이 정해진다
z = Z['style'] + .24
kids = [(-1.0, -.6), (.2, -.75), (1.2, .1)]
for (x, y), part in zip(kids, PARTS):
    rod((-.45, .6, z), (x, y, z), .06, KEY)
cyl(-.45, .6, z, .42, .32, KEY, .07)
for (x, y), part in zip(kids, PARTS):
    cyl(x, y, z, .4, .32, part[4], .07)

# 3. 레이아웃: 색 없이 자리와 크기만 있는 테두리
z = Z['layout'] + .17
for x, y, w, h, _ in PARTS:
    for sx, sy, lx, ly in ((0, h / 2, w, .08), (0, -h / 2, w, .08), (w / 2, 0, .08, h), (-w / 2, 0, .08, h)):
        box(x + sx, y + sy, z, lx + (.08 if ly == .08 else 0), ly, .16, KEY, .02)

# 4. GPU 화면
z = Z['screen'] + .18
box(0, .04, z, 2.9, 2.3, .22, INK, .1)
for x, y, w, h, c in PARTS:
    box(x, y, z + .16, w, h, .12, c, .04)
lines(-.62, -.35, z + .235, .7, INK, .2)
lines(.62, -.35, z + .235, .7, INK, .2)

finish_stack('spinon-pipeline', Z)
