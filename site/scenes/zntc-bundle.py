# ZNTC 번들링: 파일 네 개가 위에서 아래로 내려오며 금색 묶음 하나가 된다.
# 단계 순서는 zntc@80042462의 src/bundler/bundler.zig를 따른다: 그래프 → 링크 → 트리 셰이킹 → 출력
from _kit import *

W, D = 3.7, 2.7
Z = dict(files=8.4, graph=5.6, link=2.8, emit=0)
# 왼쪽, 뒤, 앞, 오른쪽. 모든 단계에서 자리와 색이 같다. 빨강은 쓰이지 않는 파일.
COLOR = [KEY, TEAL_L, LIME, RED]
CELL = [(-.86, .62), (.86, .62), (-.86, -.62), (.86, -.62)]


def lines(x, y, z, w, m, step=.2):
    for r, frac in enumerate((.6, 1, .45)):
        box(x - w * (1 - frac) / 2, y + step - r * step, z, w * frac, .075, .03, m, 0)


for z in Z.values():
    box(0, 0, z, W, D, .16, TEAL_D, .08)

# 1. 소스 파일
for (x, y), c in zip(CELL, COLOR):
    box(x, y, Z['files'] + .13, 1.25, .92, .1, c, .04)
    lines(x, y, Z['files'] + .195, .85, KEY if c is RED else INK)

# 2. 모듈 그래프
gz = Z['graph'] + .24
for a, b in ((0, 1), (0, 2), (2, 3)):
    rod((*CELL[a], gz), (*CELL[b], gz), .06, KEY)
for (x, y), c in zip(CELL, COLOR):
    cyl(x, y, gz, .4, .32, c, .07)

# 3. 링크와 트리 셰이킹: 셋은 맞붙고, 쓰이지 않는 하나는 판 아래로 떨어진다
lz = Z['link'] + .33
for i in (0, 1, 2):
    x, y = CELL[i]
    box(math.copysign(.62, x), math.copysign(.46, y), lz, 1.22, .9, .5, COLOR[i], .08)
box(1.0, -1.6, Z['link'] - .62, .95, .7, .4, RED, .07).rotation_euler = (.28, .22, -.15)

# 4. 번들
bz = Z['emit'] + .5
box(0, 0, bz, 2.5, 1.7, .84, GOLD, .13, 0, 6)
box(-.5, 0, bz, .26, 1.76, .9, TEAL, .03)
lines(.55, 0, bz + .43, 1.0, INK, .26)

# 방향 화살표: 그림을 가리지 않게 왼쪽 모서리 사이에 둔다
for a, b in (('files', 'graph'), ('graph', 'link'), ('link', 'emit')):
    x, y, m = -W / 2 + .25, D / 2 - .1, (Z[a] + Z[b]) / 2
    rod((x, y, m + .65), (x, y, m - .3), .07, GOLD)
    cone(x, y, m - .5, .22, .42, GOLD)

finish('zntc-bundle', {k: (W / 2, -D / 2, v) for k, v in Z.items()}, 4.35, 11.2)
