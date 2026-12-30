"""Cuts the crystal glow layer of each secret monster out of its action sheet, for the Mega 4 look.

Reads public/assets/anim/<id>.png + <id>.json and writes <id>_glow.png: the same frame layout at half size, transparent
everywhere except the crystal pixels (in their own colours, with a thin soft halo). The game draws it over the sprite
with additive blending, so it follows every pose. A pixel counts only when it is inside a hand-set region of that frame
AND passes that giant's colour test, so bellies, eyes, skin cracks and claws stay out.

The regions were read off enlarged frames: per action, the four frames laid out 2 x 2 at twice the sheet size.

    python tools/cut-mega-glow.py            writes every glow file (or only the giants named)
    python tools/cut-mega-glow.py --sparks   also prints where sparks rise from (paste into src/render/megaLook.ts)
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ANIM = Path(__file__).resolve().parent.parent / 'public' / 'assets' / 'anim'
ACTIONS = ['idle', 'stomp', 'roar']


def pts(text):
    """'x,y x,y ...' as a polygon."""
    return [tuple(int(v) for v in pair.split(',')) for pair in text.split()]


def circle(x, y, rx, ry=None):
    return ('oval', x, y, rx, ry or rx)


# ---------------------------------------------------------------- regions: one entry per action, four frames each

THUMPADON = {  # back and tail spikes (and the little head crest), and the cluster on the tail tip
    'idle': [
        [pts('360,80 325,45 295,45 215,112 148,245 130,300 110,315 90,300 85,240 70,250 70,330 100,368 150,350 170,310 195,270 215,230 245,195 285,180 320,150 345,110'), pts('358,72 440,68 440,88 360,98'), circle(86, 130, 70, 82)],
        [pts('1000,75 945,35 900,50 855,105 820,180 790,250 765,320 735,310 725,260 715,290 730,360 780,365 815,320 840,280 855,240 880,175 930,145 975,110'), pts('1008,45 1088,35 1088,62 1010,72'), circle(732, 140, 70, 82)],
        [pts('355,650 305,625 260,665 215,700 180,790 140,870 110,920 85,890 80,830 70,860 80,950 120,960 155,940 185,890 215,840 250,765 290,740 340,700'), pts('358,632 440,630 440,656 360,668'), circle(86, 718, 70, 84)],
        [pts('1010,690 955,650 905,690 865,715 830,790 805,850 775,900 745,900 735,850 725,880 735,950 775,965 810,935 835,900 860,860 880,800 940,780 990,730'), pts('1000,678 1086,676 1086,702 1002,712'), circle(742, 736, 68, 82)],
    ],
    'stomp': [
        [pts('360,75 300,45 260,80 215,112 180,180 145,245 125,300 95,320 80,260 65,260 75,350 120,362 150,345 170,310 205,255 245,195 300,165 345,105'), pts('365,65 440,70 440,90 365,98'), circle(80, 130, 68, 85)],
        [pts('990,45 945,45 930,90 935,115 975,100 1000,60'), pts('880,165 905,180 895,260 880,300 860,345 820,350 790,340 775,290 785,250 800,310 835,310 845,270 850,215'), circle(773, 123, 66, 84)],
        [pts('165,860 190,815 225,760 265,735 310,710 360,725 400,740 445,785 480,850 455,855 420,815 360,805 300,800 250,820 215,845 185,880 165,900'), pts('75,850 100,860 120,900 150,915 180,870 200,860 190,900 150,945 110,950 85,920'), circle(100, 715, 68, 82)],
        [pts('1000,680 960,640 920,670 875,710 840,770 810,860 775,900 745,900 740,830 728,850 735,950 775,955 810,935 840,900 870,850 900,790 950,765 1000,720'), pts('1000,650 1086,655 1086,686 1002,700'), circle(741, 720, 68, 85)],
    ],
    'roar': [
        [pts('140,330 155,290 185,240 195,200 230,160 270,125 305,100 345,115 400,122 430,170 465,190 500,270 475,280 440,250 400,235 350,225 290,235 250,260 215,290 180,325 155,345'), pts('75,270 100,260 110,330 140,340 150,360 120,385 90,370'), circle(103, 150, 68, 84)],
        [pts('775,340 800,290 820,250 830,205 860,150 915,110 965,80 1010,110 1050,105 1075,170 1110,180 1140,265 1120,275 1090,255 1050,235 985,230 925,240 880,270 840,310 800,345'), pts('720,265 745,260 760,330 790,340 800,370 770,390 740,370'), circle(731, 150, 68, 84)],
        [pts('195,880 210,870 230,840 250,795 280,755 315,720 355,695 395,710 430,730 450,770 500,775 490,795 440,790 390,810 340,810 290,835 250,870 225,895'), pts('110,880 130,860 150,920 185,930 195,950 170,975 130,950'), circle(158, 740, 68, 84)],
        [pts('1005,710 970,685 940,700 915,725 880,745 845,790 820,840 795,870 775,900 760,905 755,870 735,830 720,860 735,940 775,955 800,930 830,890 860,860 890,810 930,780 960,760 1000,740'), pts('1010,712 1086,715 1086,736 1010,742'), circle(762, 718, 68, 84)],
    ],
}

# Tidal: the shoulder crystals, and the outer edge of the dorsal fin (the second list).
TIDAL = {
    'idle': [
        ([pts('295,255 305,228 340,205 370,188 400,215 400,250 370,255 340,265 310,285')], pts('315,30 482,155 430,170 395,190 345,200')),
        ([pts('1125,240 1140,195 1190,160 1222,190 1218,210 1190,212 1150,250')], pts('1150,12 1302,115 1250,130 1195,170 1178,178')),
        ([pts('300,840 305,800 350,750 388,770 388,795 340,815 320,845')], pts('328,610 478,690 430,705 390,735 348,758')),
        ([pts('1140,875 1150,825 1190,815 1215,788 1240,810 1242,840 1195,860 1170,860')], pts('1155,625 1328,750 1270,760 1215,790 1188,808')),
    ],
    'stomp': [
        ([pts('283,235 300,190 350,152 388,185 385,195 340,215 300,245')], pts('298,12 462,105 410,130 370,152 338,158')),
        ([pts('1058,225 1070,170 1100,112 1150,135 1150,155 1110,170 1085,220')], pts('1035,72 1152,52 1172,70 1130,105 1098,130 1088,135')),
        ([pts('322,880 335,835 380,815 410,800 440,830 440,860 390,875 345,890')], pts('343,650 528,770 440,790 395,812 378,808')),
        ([pts('1140,865 1155,810 1185,795 1210,775 1240,800 1240,825 1200,840 1165,860')], pts('1158,630 1323,740 1260,755 1210,775 1188,793')),
    ],
    'roar': [
        ([pts('240,275 260,228 310,225 350,222 382,255 378,295 330,300 290,285 250,290'), pts('430,210 470,220 510,262 480,270 440,240')], pts('272,75 462,215 400,210 330,212 290,212')),
        ([pts('1092,268 1112,225 1160,225 1195,215 1240,250 1238,290 1180,290 1140,280 1100,290'), pts('1300,200 1345,205 1378,255 1350,258 1310,230')], pts('1125,72 1312,195 1240,200 1180,216 1148,212')),
        ([pts('343,835 362,785 420,775 465,800 465,835 420,840 380,838')], pts('380,636 548,760 480,760 430,773 398,773')),
        ([pts('1082,870 1100,825 1150,815 1190,808 1222,840 1215,885 1170,890 1130,870 1095,880')], pts('1112,672 1292,795 1210,795 1160,812 1138,802')),
    ],
}

# Storm: both horns, the shoulder crystals and the tail fork.
STORM = {
    'idle': [
        [pts('355,25 415,60 470,120 440,118 385,75'), pts('445,32 500,80 510,125 490,120 460,70'), pts('265,245 268,225 290,205 320,205 350,228 350,262 310,270 270,262'), pts('38,200 80,260 115,243 125,310 105,345 75,355 40,300')],
        [pts('1098,15 1160,40 1215,95 1185,98 1130,60'), pts('1188,18 1240,60 1258,100 1235,95 1200,50'), pts('1005,232 1022,198 1060,195 1092,218 1090,250 1050,262 1012,258'), pts('828,175 865,240 902,230 902,300 880,330 850,335 822,262')],
        [pts('345,620 405,650 455,710 425,710 375,660'), pts('435,622 485,660 500,712 480,705 450,660'), pts('250,840 262,820 290,803 315,825 340,830 338,860 290,868 255,858'), pts('55,800 65,748 85,762 100,700 110,790 127,790 118,845 95,875 70,870')],
        [pts('1135,652 1195,685 1245,745 1215,742 1165,695'), pts('1220,655 1270,695 1290,745 1265,738 1230,690'), pts('1042,855 1050,835 1075,822 1100,842 1125,850 1122,882 1080,885 1048,875'), pts('808,860 845,920 880,893 890,970 875,995 850,1000 812,940')],
    ],
    'stomp': [
        [pts('352,18 415,52 468,112 440,112 385,70'), pts('440,22 495,68 505,115 485,108 455,62'), pts('265,230 285,195 320,192 350,220 348,248 310,255 270,248'), pts('48,220 90,290 122,260 128,330 110,362 85,365 50,300')],
        [pts('955,18 1010,20 1075,55 1050,65 995,50'), pts('1040,15 1095,40 1110,52 1085,55 1050,35'), pts('928,205 940,170 965,160 975,170 995,155 1012,190 975,210 940,222'), pts('788,272 825,340 858,305 866,370 850,405 828,405 792,335')],
        [pts('468,788 520,825 550,905 525,900 485,840'), pts('555,808 590,850 600,912 575,895 560,850'), pts('305,925 315,905 345,890 370,915 395,918 392,955 350,960 312,945'), pts('58,908 95,950 135,860 120,925 132,940 120,975 95,1000 65,970')],
        [pts('1122,625 1185,655 1235,715 1205,712 1150,668'), pts('1210,628 1262,668 1280,715 1255,710 1220,665'), pts('1035,830 1048,810 1075,796 1100,818 1122,820 1118,855 1075,860 1040,848'), pts('815,802 850,880 892,845 892,920 875,950 850,950 815,880')],
    ],
    'roar': [
        [pts('380,170 420,190 460,300 440,300 390,225'), pts('468,188 500,230 510,300 490,290 470,235'), pts('215,290 225,265 260,250 285,290 308,295 305,335 260,335 228,312'), pts('48,180 72,130 82,175 138,105 125,185 128,195 95,240 75,250 55,225')],
        [pts('1150,175 1185,190 1237,300 1215,298 1165,230'), pts('1240,190 1272,235 1285,298 1265,290 1240,230'), pts('992,290 1002,268 1038,252 1062,290 1082,295 1080,338 1035,338 1005,315'), pts('812,188 840,145 850,185 902,122 890,195 895,205 862,250 840,262 818,235')],
        [pts('438,745 490,748 575,790 520,795 470,775'), pts('535,742 580,745 625,772 590,775 555,765'), pts('330,885 345,860 378,868 398,895 412,925 408,960 370,955 340,920'), pts('102,790 120,800 158,745 160,830 170,838 165,870 145,895 120,890 102,840')],
        [pts('1122,650 1182,680 1232,740 1205,736 1150,692'), pts('1210,652 1260,690 1278,742 1255,735 1220,690'), pts('1040,855 1052,835 1075,820 1100,842 1122,846 1118,878 1075,882 1045,872'), pts('815,788 850,865 890,832 895,905 875,935 852,940 815,870')],
    ],
}

# Grove: everything teal on the shell (the colour test keeps moss and flowers out).
GROVE = {
    'idle': [[pts(p)] for p in (
        '200,370 230,240 320,140 420,110 480,175 470,230 400,280 300,350', '920,370 950,230 1040,130 1140,100 1200,175 1190,230 1120,290 1020,370',
        '200,940 230,810 320,720 420,675 470,745 460,800 390,860 290,940', '920,940 950,810 1040,720 1140,690 1200,760 1190,810 1120,870 1010,940')],
    'stomp': [[pts(p)] for p in (
        '195,360 225,230 320,140 410,100 470,170 465,220 400,280 290,360', '915,380 930,220 1010,110 1080,90 1115,130 1095,200 1040,290 980,380',
        '180,940 230,830 320,750 440,725 485,810 460,840 390,870 280,945', '920,940 950,810 1040,720 1140,680 1200,750 1190,810 1120,870 1010,940')],
    'roar': [[pts(p)] for p in (
        '225,390 260,260 380,150 470,140 520,230 500,270 420,320 300,390', '940,390 975,260 1090,145 1180,135 1230,230 1210,270 1130,320 1010,390',
        '230,970 270,850 380,730 490,725 550,815 530,850 440,900 320,970', '925,975 960,845 1080,725 1180,720 1220,810 1200,850 1120,900 1000,975')],
}

# Mist: the small shoulder crystal (and its twin when it shows), then the mane and back wisps, lit only faintly.
MIST = {
    'idle': [
        ([circle(306, 238, 20, 34)], [pts('165,200 200,150 260,130 340,60 365,65 345,150 300,175 240,205 205,240'), pts('230,280 270,270 280,330 300,400 270,420 260,390 232,340')]),
        ([circle(968, 236, 20, 34)], [pts('815,150 860,115 940,90 1005,55 1025,65 1000,150 940,190 860,230'), pts('893,285 940,270 945,340 960,400 930,415 905,380 893,330')]),
        ([circle(308, 862, 20, 34)], [pts('135,790 190,720 270,680 350,670 350,720 300,760 200,825'), pts('232,905 280,890 285,960 305,1025 270,1045 262,1000 238,950')]),
        ([circle(982, 876, 22, 34)], [pts('820,810 870,760 950,730 1030,690 1045,700 1010,780 930,830 855,870'), pts('893,910 940,900 950,970 965,1030 935,1040 910,1000 895,960')]),
    ],
    'stomp': [
        ([circle(294, 240, 20, 34)], [pts('155,210 190,170 260,130 335,68 355,80 320,160 250,220 180,250'), pts('222,285 268,275 270,345 290,400 260,420 248,380 225,345')]),
        ([circle(1019, 195, 20, 34)], [pts('830,200 870,160 940,120 1005,40 1030,50 990,160 940,200 885,245'), pts('958,245 1000,235 1005,300 1040,360 1000,375 975,330 960,290')]),
        ([circle(408, 983, 30, 42)], [pts('330,905 470,870 540,900 555,925 470,925 340,945'), pts('255,1020 330,940 380,930 390,960 330,990 260,1045')]),
        ([circle(969, 858, 20, 34)], [pts('820,810 870,760 950,720 1030,685 1045,700 1010,780 930,820 860,870'), pts('895,895 940,895 945,960 965,1020 935,1040 910,990')]),
    ],
    'roar': [
        ([circle(388, 362, 28, 42), circle(506, 388, 10, 22)], [pts('280,262 320,222 400,245 520,275 500,310 400,290 330,290 285,285'), pts('240,420 300,330 360,310 370,350 320,390 260,440')]),
        ([circle(1050, 362, 28, 42), circle(1168, 385, 10, 22)], [pts('942,255 965,215 1050,240 1180,275 1165,310 1070,290 990,280'), pts('900,420 960,330 1025,310 1035,350 985,390 920,440')]),
        ([circle(400, 990, 28, 40), circle(510, 1015, 10, 22)], [pts('285,880 290,845 380,850 520,870 510,900 420,905 300,912'), pts('245,1050 300,960 370,940 380,980 320,1020 265,1075')]),
        ([circle(1056, 987, 28, 40), circle(1170, 1012, 10, 22)], [pts('950,885 990,840 1060,865 1200,905 1180,940 1090,920 1000,905'), pts('905,1050 960,960 1030,935 1040,975 990,1020 925,1070')]),
    ],
}

# Prism: head crest, crystal wing and tail flower, in their own rainbow colours.
PRISM = {
    'idle': [
        [pts('432,85 475,50 510,30 545,45 568,75 568,125 540,120 510,110 485,135 470,140 435,125'), pts('222,388 260,290 330,200 390,165 428,170 430,200 410,290 385,310 330,400 290,450 240,440 230,395'), circle(115, 370, 52)],
        [pts('1325,80 1360,50 1395,22 1430,35 1450,70 1448,110 1425,105 1400,100 1378,135 1365,140 1325,120'), pts('1130,395 1165,290 1230,200 1280,165 1300,175 1295,240 1280,300 1240,400 1190,460 1155,440'), circle(1040, 412, 52)],
        [pts('400,665 440,630 472,600 510,612 535,640 535,690 510,685 480,685 455,715 440,720 400,695'), pts('195,960 230,850 300,780 370,745 388,755 385,830 360,900 320,960 260,1030 235,1000'), circle(145, 752, 56)],
        [pts('1345,695 1385,655 1420,632 1460,650 1480,685 1478,730 1455,718 1425,712 1400,745 1390,755 1345,730'), pts('1148,990 1180,880 1250,800 1310,770 1335,780 1330,850 1300,920 1250,1010 1200,1050 1170,1040'), circle(1012, 963, 54)],
    ],
    'stomp': [
        [pts('440,90 480,60 512,38 545,52 565,85 565,125 535,115 505,112 480,140 470,145 440,125'), pts('215,370 250,280 320,180 390,138 418,150 410,230 390,300 330,370 270,420 230,410'), circle(112, 378, 52)],
        [pts('1195,85 1220,60 1235,22 1270,20 1305,40 1308,75 1280,80 1262,90 1240,130 1225,135 1195,115'), pts('1095,435 1100,320 1130,230 1180,160 1215,170 1240,230 1240,330 1220,400 1160,470 1140,460 1130,435'), circle(1018, 462, 52)],
        [pts('485,825 520,790 555,758 580,775 600,770 620,815 615,855 585,850 555,840 530,870 500,865'), pts('220,1005 260,920 330,830 420,780 450,790 450,850 415,900 350,970 290,1025 240,1025'), circle(160, 945, 52)],
        [pts('1345,695 1385,655 1418,630 1455,650 1478,685 1475,728 1450,718 1420,712 1398,745 1388,752 1345,730'), pts('1143,990 1180,880 1250,795 1310,755 1335,770 1325,850 1295,920 1245,1010 1190,1045'), circle(1027, 965, 54)],
    ],
    'roar': [
        [pts('525,230 560,205 600,180 625,195 655,205 675,250 665,300 640,290 615,300 590,310 560,290 535,270'), pts('245,390 300,290 380,220 470,200 510,225 500,260 450,330 380,410 300,440 260,440 250,400'), circle(175, 300, 54)],
        [pts('1430,210 1470,165 1505,135 1530,170 1555,155 1590,210 1580,270 1550,265 1520,265 1500,290 1475,270 1440,260'), pts('1165,385 1220,280 1300,210 1390,188 1425,215 1420,250 1360,320 1290,400 1220,440 1180,430'), circle(1100, 298, 52)],
        [pts('430,765 470,770 495,737 520,765 540,755 565,785 570,820 545,815 510,815 485,860 460,862 430,830'), pts('120,975 170,900 260,835 340,806 378,825 375,880 320,940 230,995 160,1010 130,990'), circle(58, 980, 44)],
        [pts('1355,700 1390,665 1420,640 1455,655 1480,688 1480,730 1455,722 1425,716 1405,748 1392,755 1355,732'), pts('1145,990 1180,885 1250,800 1310,765 1338,775 1330,850 1300,920 1250,1000 1195,1045'), circle(1028, 992, 54)],
    ],
}


def hsv(rgb):
    """Hue in degrees, saturation and value 0..1."""
    r, g, b = (rgb[..., i].astype(float) / 255 for i in range(3))
    v = np.maximum(np.maximum(r, g), b)
    c = v - np.minimum(np.minimum(r, g), b)
    safe = np.where(c == 0, 1, c)
    h = np.select([v == r, v == g], [((g - b) / safe) % 6, (b - r) / safe + 2], (r - g) / safe + 4) * 60
    return np.where(c == 0, 0, h), np.where(v == 0, 0, c / np.where(v == 0, 1, v)), v


def between(h, lo, hi):
    return (h >= lo) & (h <= hi)


# The colour test of each giant: which pixels inside its regions are crystal.
TESTS = {
    'thumpadon': lambda h, s, v: between(h, 17, 56) & (s > 0.5) & (v > 0.74),
    'thumpadon_tidal': lambda h, s, v: between(h, 130, 192) & (s > 0.1) & (v > 0.6),
    'thumpadon_storm': lambda h, s, v: between(h, 30, 60) & (s > 0.55) & (v > 0.7),
    'thumpadon_grove': lambda h, s, v: between(h, 140, 195) & (s > 0.3) & (v > 0.28),
    'thumpadon_mist': lambda h, s, v: between(h, 140, 255) & (((s > 0.36) & (v > 0.5)) | (v > 0.86)),
    'thumpadon_prism': lambda h, s, v: (s > 0.42) & (v > 0.5),
    'thumpadon_frost': lambda h, s, v: between(h, 165, 206) & (s > 0.22) & (v > 0.68),
    'thumpadon_crystal': lambda h, s, v: between(h, 250, 322) & (s > 0.45) & (v > 0.5),
    'thumpadon_moon': lambda h, s, v: between(h, 36, 64) & (s > 0.28) & (v > 0.78),
    'thumpadon_dino': lambda h, s, v: between(h, 6, 54) & (s > 0.72) & (v > 0.72),
    'thumpadon_star': lambda h, s, v: between(h, 165, 206) & (s > 0.2) & (v > 0.62),
    'thumpadon_robot': lambda h, s, v: between(h, 180, 232) & (s > 0.4) & (v > 0.55),
    'thumpadon_candy': lambda h, s, v: between(h, 290, 336) & (s > 0.26) & (v > 0.72),
    'thumpadon_space': lambda h, s, v: between(h, 185, 232) & (s > 0.55) & (v > 0.55),
    'thumpadon_sun': lambda h, s, v: (between(h, 14, 31) & (s > 0.82) & (v > 0.88)) | (between(h, 31, 54) & (s > 0.86) & (v > 0.97)),
    'thumpadon_mars': lambda h, s, v: between(h, 325, 358) & (s > 0.62) & (v > 0.4),
    'thumpadon_saturn': lambda h, s, v: between(h, 36, 62) & (s > 0.6) & (v > 0.7),
}


def back(n, text):
    """A polygon in the frame's own pixels (398 x 296), moved to its place in the enlarged 2 x 2 layout."""
    return [[(2 * x + (n % 2) * 398 * 2, 2 * y + (n // 2) * 296 * 2) for x, y in pts(text)]]


FROST = {  # the whole row of ice down the back, and the ball on the tail tip: only that side of him, so no belly or eye
    'idle': [
        back(0, '0,30 222,30 222,75 190,100 150,200 100,235 0,250'),
        back(1, '0,30 215,30 215,72 185,100 150,200 100,235 0,250'),
        back(2, '0,80 62,80 110,140 135,90 165,40 215,28 215,70 190,95 160,170 110,195 40,180 0,150'),
        back(3, '0,30 218,30 218,72 188,100 150,200 100,235 0,250'),
    ],
    'stomp': [
        back(0, '0,30 194,30 194,70 165,100 130,200 90,240 0,262'),
        back(1, '60,20 136,20 136,60 128,100 128,190 110,240 60,275 0,280 0,220 80,215 85,100'),
        back(2, '0,190 60,190 110,110 150,70 215,70 258,110 258,124 200,124 150,128 100,200 60,240 0,255'),
        back(3, '0,30 212,30 212,68 180,95 145,200 100,240 0,262'),
    ],
    'roar': [
        back(0, '0,150 90,150 130,90 170,70 240,70 262,105 262,124 190,128 130,180 100,215 0,225'),
        back(1, '0,150 85,150 120,100 150,72 235,72 256,105 256,128 190,130 140,170 100,222 0,225'),
        back(2, '0,160 80,160 125,110 160,75 235,68 266,95 266,112 210,124 150,170 100,215 0,232'),
        back(3, '0,155 85,155 125,100 160,75 235,70 262,105 262,126 195,130 140,180 100,215 0,230'),
    ],
}


def everywhere(n, fw=384, fh=294):
    """The whole frame: Gemadon's crystals are the only strong purple and pink on him, but for his eye (EYES)."""
    w, h = fw * 2, fh * 2
    x, y = (n % 2) * w, (n // 2) * h
    return [[(x, y), (x + w, y), (x + w, y + h), (x, y + h)]]


CRYSTAL = {action: [everywhere(n) for n in range(4)] for action in ACTIONS}
# Lunadon's gold and Volcadon's lava, the same way.
MOON = {action: [everywhere(n, 370, 288) for n in range(4)] for action in ACTIONS}
DINO = {action: [everywhere(n, 362, 271) for n in range(4)] for action in ACTIONS}
# Cosmodon's turquoise stars.
STAR = {action: [everywhere(n, 382, 284) for n in range(4)] for action in ACTIONS}
# Robodon's blue energy spikes.
ROBOT = {action: [everywhere(n, 362, 297) for n in range(4)] for action in ACTIONS}
# Sugadon's pink rock candy.
CANDY = {action: [everywhere(n, 386, 290) for n in range(4)] for action in ACTIONS}
# Astrodon's back spikes.
SPACE = {action: [everywhere(n, 380, 292) for n in range(4)] for action in ACTIONS}
# Solardon's back spikes.
SUN = {action: [everywhere(n, 414, 305) for n in range(4)] for action in ACTIONS}
# Marsadon's back spikes.
MARS = {action: [everywhere(n, 390, 305) for n in range(4)] for action in ACTIONS}
# Ringadon's back spikes.
SATURN = {action: [everywhere(n, 396, 345) for n in range(4)] for action in ACTIONS}
# His eye in every frame, in the frame's own pixels: never part of the glow.
EYES = {
    'thumpadon_crystal': {
    'idle': [(238, 52), (221, 45), (223, 41), (237, 52)],
    'stomp': [(224, 35), (149, 16), (259, 125), (235, 48)],
    'roar': [(291, 140), (288, 151), (298, 96), (268, 122)],
    },
    'thumpadon_moon': {
        'idle': [(223, 39), (215, 31), (216, 25), (227, 46)],
        'stomp': [(212, 35), (144, 27), (273, 142), (222, 35)],
        'roar': [(277, 162), (243, 47), (291, 83), (234, 67)],
    },
    'thumpadon_dino': {
        'idle': [(227, 29), (219, 23), (211, 19), (223, 37)],
        'stomp': [(196, 25), (171, 26), (267, 128), (220, 25)],
        'roar': [(269, 150), (257, 133), (271, 90), (252, 112)],
    },
    'thumpadon_star': {
        'idle': [(230, 47), (219, 36), (222, 32), (236, 50)],
        'stomp': [(229, 35), (135, 16), (273, 137), (232, 41)],
        'roar': [(283, 153), (282, 165), (292, 125), (279, 163)],
    },
}
REGIONS = {'thumpadon': THUMPADON, 'thumpadon_tidal': TIDAL, 'thumpadon_storm': STORM, 'thumpadon_grove': GROVE, 'thumpadon_mist': MIST, 'thumpadon_prism': PRISM, 'thumpadon_frost': FROST, 'thumpadon_crystal': CRYSTAL, 'thumpadon_moon': MOON, 'thumpadon_dino': DINO, 'thumpadon_star': STAR, 'thumpadon_robot': ROBOT, 'thumpadon_candy': CANDY, 'thumpadon_space': SPACE, 'thumpadon_sun': SUN, 'thumpadon_mars': MARS, 'thumpadon_saturn': SATURN}
# How strong the faint parts are (Tidal's fin edge, Mist's wisps).
FAINT = {'thumpadon_tidal': 0.55, 'thumpadon_mist': 0.3}


def region_mask(shapes, size, n, fw, fh):
    """The shapes (coordinates in the 2 x 2 enlarged layout) as a mask of one frame."""
    ox, oy = (n % 2) * fw * 2, (n // 2) * fh * 2
    img = Image.new('L', size, 0)
    draw = ImageDraw.Draw(img)
    for shape in shapes:
        if shape[0] == 'oval':
            _, x, y, rx, ry = shape
            draw.ellipse([(x - rx - ox) / 2, (y - ry - oy) / 2, (x + rx - ox) / 2, (y + ry - oy) / 2], fill=255)
        else:
            draw.polygon([((x - ox) / 2, (y - oy) / 2) for x, y in shape], fill=255)
    return np.array(img) > 0


def frame_glow(giant, frame, spec, n, eye=None):
    """One frame's glow as (RGBA array, the mask of the true crystals)."""
    arr = np.array(frame).astype(float)
    rgb, alpha = arr[..., :3], arr[..., 3]
    h, s, v = hsv(arr[..., :3].astype(np.uint8))
    fh, fw = alpha.shape
    solid = alpha > 90
    test = TESTS[giant](h, s, v)
    faint = np.zeros_like(solid)
    if giant == 'thumpadon_tidal':
        crystal_shapes, fin = spec
        crystals = region_mask(crystal_shapes, (fw, fh), n, fw, fh) & test & solid
        # The fin's edge: its pixels within a few of the empty background.
        outside = Image.fromarray(((alpha < 60) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(11))
        faint = region_mask([fin], (fw, fh), n, fw, fh) & (np.array(outside) > 0) & solid & between(h, 150, 215)
    elif giant == 'thumpadon_mist':
        crystal_shapes, wisps = spec
        crystals = region_mask(crystal_shapes, (fw, fh), n, fw, fh) & test & solid
        faint = region_mask(wisps, (fw, fh), n, fw, fh) & (alpha > 60) & (v > 0.5)
    else:
        crystals = region_mask(spec, (fw, fh), n, fw, fh) & test & solid

    if eye:
        yy, xx = np.mgrid[:fh, :fw]
        crystals &= (xx - eye[0]) ** 2 + (yy - eye[1]) ** 2 > 16 ** 2

    # The crystals' own colour with most of its grey-white part taken out, so adding it never bleaches them.
    low = rgb.min(axis=2, keepdims=True)
    colour = rgb - 0.6 * low
    colour *= (rgb.max(axis=2, keepdims=True) / np.maximum(colour.max(axis=2, keepdims=True), 1))

    strength = np.where(crystals, 1.0, 0.0)
    strength = np.maximum(strength, np.where(faint, FAINT.get(giant, 0), 0.0))
    premult = colour * strength[..., None]

    def blur(channel, radius):
        return np.array(Image.fromarray(np.clip(channel, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius))).astype(float)

    soft = blur(strength * 255, 0.8) / 255
    wide = blur(strength * 255, 3.5) / 255
    halo = wide * 0.5
    a = np.maximum(soft, halo)
    wide_colour = np.stack([blur(premult[..., i], 3.5) for i in range(3)], axis=2) / np.maximum(wide, 1 / 255)[..., None]
    out_colour = np.where(strength[..., None] > 0, colour, wide_colour)
    a = np.where(a < 0.03, 0, a)
    out_colour = np.where(a[..., None] > 0, out_colour, 0)
    out = np.dstack([np.clip(out_colour, 0, 255), a * 255]).astype(np.uint8)
    return out, crystals


def spark_points(mask, origin):
    """Four crystal pixels spread along the giant, near the top of each, as offsets from the feet."""
    ys, xs = np.nonzero(mask)
    order = np.argsort(xs, kind='stable')
    points = []
    for part in np.array_split(order, 4):
        top = part[np.argsort(ys[part], kind='stable')][len(part) // 8]
        points.append((int(round(xs[top] - origin[0])), int(round(ys[top] - origin[1]))))
    return points


def main():
    sparks = {}
    # Name giants to do only those.
    only = [a for a in sys.argv[1:] if a in REGIONS] or list(REGIONS)
    for giant in only:
        regions = REGIONS[giant]
        meta = json.loads((ANIM / f'{giant}.json').read_text())
        sheet = Image.open(ANIM / f'{giant}.png').convert('RGBA')
        out = Image.new('RGBA', (sheet.width // 2, sheet.height // 2), (0, 0, 0, 0))
        for action in ACTIONS:
            for n in range(4):
                r = meta['frames'][f'{action}_{n}']['frame']
                frame = sheet.crop((r['x'], r['y'], r['x'] + r['w'], r['y'] + r['h']))
                glow, crystals = frame_glow(giant, frame, regions[action][n], n, EYES.get(giant, {}).get(action, [None] * 4)[n])
                if not crystals.any():
                    raise SystemExit(f'{giant} {action}_{n}: no crystal pixels')
                origin = meta['meta']['origin']
                sparks.setdefault(giant, []).append(spark_points(crystals, (origin['x'] * r['w'], origin['y'] * r['h'])))
                # Halve with premultiplied colour, so empty pixels do not darken the edges.
                small = Image.fromarray(glow, 'RGBA').convert('RGBa').resize((r['w'] // 2, r['h'] // 2), Image.LANCZOS).convert('RGBA')
                out.paste(small, (r['x'] // 2, r['y'] // 2))
        path = ANIM / f'{giant}_glow.png'
        # A 256-colour palette keeps the files small; a soft glow loses nothing by it.
        out.quantize(colors=256, method=Image.Quantize.FASTOCTREE).save(path, optimize=True)
        print(f'{path.name}: {path.stat().st_size // 1024} KB')
    if '--sparks' in sys.argv:
        for giant, frames in sparks.items():
            print(f"{giant}: [{', '.join('[' + ', '.join(f'[{x}, {y}]' for x, y in f) + ']' for f in frames)}],")


if __name__ == '__main__':
    main()
