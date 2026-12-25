# Hwpjs: 문서 파일이 엔진과 편집기 코어를 거쳐 화면에 오른다.
# 역할 나눔은 hwpjs의 편집기 코어 구조(원본·저장·이력은 Zig 엔진, 코어는 상태 읽기와 명령 전달)를 따른다
from _kit import *

Z = stack('file', 'engine', 'core', 'screen')

# 1. 문서 파일 두 가지
z = Z['file'] + .13
for x, c in ((-.85, TEAL_L), (.85, LIME)):
    box(x, 0, z, 1.35, 1.95, .1, c, .04)
    lines(x, .3, z + .065, .95, INK, .24, (.6, 1, .8), .08)
    for i in (0, 1):
        box(x - .24 + i * .48, -.6, z + .065, .43, .3, .03, KEY, 0)

# 2. Zig 엔진: 원본과 실행 취소 이력을 쥔 금색 상자
z = Z['engine'] + .08
box(0, 0, z + .42, 1.9, 1.5, .8, GOLD, .15, 0, 6)
box(0, 0, z + .88, 1.0, .8, .1, KEY, .04)
lines(0, 0, z + .945, .7, INK, .18)

# 3. 편집기 코어: 화면 연결이 꽂히는 자리
z = Z['core'] + .25
box(0, 0, z, 1.5, 1.2, .34, TEAL_L, .08)
for x, y in ((-1.3, 0), (1.3, 0), (0, .98), (0, -.98)):
    rod((x * .55, y * .55, z), (x, y, z), .07, KEY)
    box(x, y, z, .5, .42, .3, KEY, .07)

# 4. 화면: 글과 표가 있는 쪽, 금색 커서
z = Z['screen'] + .14
box(0, 0, z, 2.9, 2.2, .12, KEY, .05)
lines(-.1, .55, z + .075, 2.1, INK, .24, (.55, 1, .8), .09)
for r in range(2):
    for c in range(3):
        box(-.75 + c * .75, -.33 - r * .36, z + .075, .7, .31, .03, TEAL_L if r else TEAL, 0)
box(.68, .31, z + .1, .07, .26, .07, GOLD, 0)

finish_stack('hwpjs-engine', Z)
