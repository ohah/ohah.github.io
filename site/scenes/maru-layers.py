# Maru 계층 구조: 키 입력이 위에서 아래로 내려오며 화면이 된다.
# 순서는 글에 있던 도식을 따른다: App Host → SurfaceRuntime·PtySession → TerminalCore → 화면
from _kit import *

W, D = 3.7, 2.7
Z = dict(host=8.4, runtime=5.6, core=2.8, screen=0)

for z in Z.values():
    box(0, 0, z, W, D, .16, TEAL_D, .08)

# 1. App Host: 자판 몇 개만 남긴 키보드. 금색이 방금 누른 키
kz = Z['host'] + .2
for r in (0, 1):
    for i in range(5):
        box(-1.36 + i * .68, .74 - r * .74, kz, .58, .62, .26, KEY, .06)
box(-1.36, -.74, kz, .58, .62, .26, KEY, .06)
box(0, -.74, kz, 1.94, .62, .26, KEY, .06)
box(1.36, -.74, kz - .05, .58, .62, .26, GOLD, .06)

# 2. SurfaceRuntime과 PtySession: 셸로 이어지는 연결
rz = Z['runtime'] + .33
rod((-.7, 0, rz), (1.0, 0, rz), .08, KEY)
box(-.8, 0, rz, 1.3, 1.3, .5, TEAL_L, .1)
cyl(1.0, 0, rz + .08, .5, .66, RED, .07)

# 3. TerminalCore: 왕관을 쓴 금색 코어 하나만
cz = Z['core'] + .08
box(0, 0, cz + .46, 1.4, 1.4, .9, GOLD, .16, 0, 6)
top = cz + .98
cyl(0, 0, top, .46, .16, GOLD, .03)
ball(0, 0, top + .06, .3, RED)
for i in range(7):
    a = i / 7 * math.tau
    x, y = math.cos(a), math.sin(a)
    cone(x * .4, y * .4, top + .2, .15, .34, GOLD).rotation_euler = (-y * .18, x * .18, 0)
    ball(x * .44, y * .44, top + .4, .065, TEAL_L)

# 4. 화면
pz = Z['screen'] + .14
box(0, 0, pz, 3.1, 2.1, .14, INK, .06)
box(0, .86, pz + .08, 2.96, .26, .04, TEAL, .02)
for i, m in enumerate((RED, GOLD, LIME)):
    cyl(-1.3 + i * .2, .86, pz + .12, .06, .05, m, .01)
for r, (w, m) in enumerate(((1.1, LIME), (1.9, KEY), (.7, LIME))):
    box(-1.3 + w / 2, .4 - r * .42, pz + .09, w, .13, .03, m, 0)
box(-.38, -.44, pz + .1, .18, .26, .05, GOLD, 0)

# 방향 화살표: 그림을 가리지 않게 왼쪽 모서리 사이에 둔다
for a, b in (('host', 'runtime'), ('runtime', 'core'), ('core', 'screen')):
    x, y, m = -W / 2 + .25, D / 2 - .1, (Z[a] + Z[b]) / 2
    rod((x, y, m + .65), (x, y, m - .3), .07, GOLD)
    cone(x, y, m - .5, .22, .42, GOLD)

finish('maru-layers', {k: (W / 2, -D / 2, v) for k, v in Z.items()}, 4.35, 11.2)
