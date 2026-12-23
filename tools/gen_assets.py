"""Generate / normalize Part 2 archival evidence JPEGs (no single-file bundling).

Usage (from project root):
    python tools/gen_assets.py   # regenerate the 5 synthetic evidence images and normalize widths <= 880px
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
import math
import random
import re

ROOT = Path(__file__).resolve().parents[1]
IMG_DIR = ROOT / "assets" / "images"

FONT_SONG = r"C:\Windows\Fonts\simsun.ttc"
FONT_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"
FONT_KAI = r"C:\Windows\Fonts\simkai.ttf"
HANGUL_RE = re.compile(r"[\uac00-\ud7a3\u3130-\u318f\ua960-\ua97f\ud7b0-\ud7ff]")

RENAME_MAP = {
    "watermarked_img_10537639551648322741_web.jpg": "ev_raid_modem_web.jpg",
    "watermarked_img_12234345562838626740_web.jpg": "ev_1987_equity_fax_web.jpg",
    "watermarked_img_12818853400079770228_web.jpg": "ev_1986_construction_web.jpg",
    "watermarked_img_13293966447300908340_web.jpg": "ev_gu_taicheng_web.jpg",
    "watermarked_img_1340821040907607489_web.jpg": "ev_b2_cold_door_web.jpg",
    "watermarked_img_15676778318842452909_web.jpg": "ev_tea_tin_web.jpg",
    "watermarked_img_16416638390003995335_web.jpg": "ev_1987_carbon_letter_web.jpg",
    "watermarked_img_17637314306965330169_web.jpg": "ev_zhao_fengji_web.jpg",
    "watermarked_img_296544918945022003_web.jpg": "ev_dawn_harbor_web.jpg",
    "watermarked_img_3818448555887998347_web.jpg": "ev_che_sung_hoon_id_web.jpg",
    "watermarked_img_3908956233591549459_web.jpg": "ev_1982_land_deed_web.jpg",
    "watermarked_img_4889215462564663571_web.jpg": "ev_1986_zhao_visit_web.jpg",
    "watermarked_img_5198187758231650957_web.jpg": "ev_1990_registry_web.jpg",
    "watermarked_img_5496291996407444692_web.jpg": "ev_b1_desk_web.jpg",
    "watermarked_img_6019783852946829140_web.jpg": "ev_jung_soo_yeon_id_web.jpg",
    "watermarked_img_6213155138897644421_web.jpg": "ev_1985_slips_web.jpg",
    "watermarked_img_8943378971624841116_web.jpg": "ev_park_sungil_id_web.jpg",
    "watermarked_img_9326855078531901192_web.jpg": "ev_380v_box_web.jpg",
    "watermarked_img_9820792631130980310_web.jpg": "ev_jise_ext_web.jpg",
}


def fnt(size, bold=False, kai=False):
    path = FONT_KAI if kai and Path(FONT_KAI).exists() else (FONT_BOLD if bold else FONT_SONG)
    return ImageFont.truetype(path, size)


def draw_mixed(d, xy, text, font, fill, size=17):
    """Render Chinese text (Hangul is forbidden in all localized evidence)."""
    if HANGUL_RE.search(text):
        raise ValueError(f"Hangul is not allowed in localized text: {text}")
    d.text(xy, text, font=font, fill=fill)


def make_paper(w, h, rgb=(238, 231, 212), seed=1997, fold=True):
    rng = random.Random(seed)
    im = Image.new("RGB", (w, h), rgb)
    px = im.load()
    cx, cy = w * 0.5, h * 0.5
    maxd = (cx * cx + cy * cy) ** 0.5
    for y in range(h):
        dy = y - cy
        row_shift = rng.randint(-2, 2) if (y % 3 == 0) else 0
        for x in range(w):
            dx = x - cx
            dist = ((dx * dx + dy * dy) ** 0.5) / maxd
            vig = int(-18 * (dist ** 2.1))
            grain = rng.randint(-5, 5) + row_shift
            # subtle warm edge aging
            r = max(0, min(255, rgb[0] + grain + vig))
            g = max(0, min(255, rgb[1] + grain + vig - int(3 * dist)))
            b = max(0, min(255, rgb[2] + grain + vig - int(7 * dist)))
            px[x, y] = (r, g, b)
    d = ImageDraw.Draw(im)
    # Subtle paper fiber flecks
    for _ in range(int(w * h / 4200)):
        fx, fy = rng.randint(4, w - 5), rng.randint(4, h - 5)
        fl = rng.randint(2, 6)
        c = tuple(max(0, c0 - rng.randint(14, 28)) for c0 in rgb)
        d.line((fx, fy, fx + fl, fy + rng.randint(-1, 1)), fill=c, width=1)
    if fold:
        fy = int(h * 0.505)
        for off, delta in ((-2, -6), (-1, -13), (0, -18), (1, 10), (2, 4)):
            yy = fy + off
            if 0 <= yy < h:
                for x in range(w):
                    r0, g0, b0 = px[x, yy]
                    px[x, yy] = (max(0, min(255, r0 + delta)), max(0, min(255, g0 + delta)), max(0, min(255, b0 + delta)))
    return im


def stamp_seal(doc, box, text, font, angle=-6, color=(168, 36, 30), seed=87):
    """Draw a red rubber seal with realistic ink speckles and multiply blending."""
    x0, y0, x1, y1 = box
    sw, sh = x1 - x0 + 40, y1 - y0 + 40
    layer = Image.new("RGB", (sw, sh), (255, 255, 255))
    ld = ImageDraw.Draw(layer)
    ld.ellipse((20, 20, sw - 20, sh - 20), outline=color, width=4)
    ld.ellipse((26, 26, sw - 26, sh - 26), outline=color, width=1)
    ld.multiline_text((sw // 2, sh // 2), text, font=font, fill=color, anchor="mm", align="center", spacing=4)
    rng = random.Random(seed)
    lpx = layer.load()
    for _ in range(int(sw * sh * 0.06)):
        sx, sy = rng.randint(0, sw - 1), rng.randint(0, sh - 1)
        if lpx[sx, sy] != (255, 255, 255):
            lpx[sx, sy] = (242, 232, 228)
    layer = layer.rotate(angle, resample=Image.BICUBIC, fillcolor=(255, 255, 255))
    patch = doc.crop((x0 - 20, y0 - 20, x1 + 20, y1 + 20))
    blended = ImageChops.multiply(patch, layer)
    doc.paste(blended, (x0 - 20, y0 - 20))


NO_LINE_START = set("，。、；：！？）》】”’,.!?;:)]}")


def wrap(draw, text, font, width):
    lines, cur = [], ""
    for ch in text:
        if ch == "\n":
            lines.append(cur)
            cur = ""
            continue
        if cur and draw.textlength(cur + ch, font=font) > width:
            if ch in NO_LINE_START and len(cur) >= 2:
                lines.append(cur[:-1])
                cur = cur[-1] + ch
            else:
                lines.append(cur)
                cur = ch
        else:
            cur += ch
    if cur:
        lines.append(cur)
    return lines


def draw_para(draw, x, y, text, font, width, fill=(28, 26, 22), lh=None):
    lh = lh or int(font.size * 1.6)
    for line in wrap(draw, text, font, width):
        draw.text((x, y), line, font=font, fill=fill)
        y += lh
    return y


def mount_on_desk(doc, label, tilt=0.45):
    dw = 784
    dh = max(1, int(round(dw * doc.height / doc.width)))
    doc = doc.resize((dw, dh), Image.LANCZOS)
    canvas = Image.new("RGB", (dw + 96, dh + 96), (34, 30, 26))
    # Subtle wood desk grain
    cpx = canvas.load()
    for y in range(canvas.height):
        g = ((y * 7) % 5) - 2
        for x in range(canvas.width):
            cpx[x, y] = (34 + g, 30 + g, 26 + g)
    doc_rgba = doc.convert("RGBA")
    rot_doc = doc_rgba.rotate(tilt, resample=Image.BICUBIC, expand=True, fillcolor=(0, 0, 0, 0))
    ox = (canvas.width - rot_doc.width) // 2
    oy = (canvas.height - rot_doc.height) // 2 + 12
    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    alpha = rot_doc.split()[3]
    sh_solid = Image.new("RGBA", rot_doc.size, (0, 0, 0, 165))
    shadow.paste(sh_solid, (ox + 6, oy + 7), alpha)
    shadow = shadow.filter(ImageFilter.GaussianBlur(9))
    canvas = Image.alpha_composite(canvas.convert("RGBA"), shadow)
    canvas.paste(rot_doc, (ox, oy), rot_doc)
    canvas = canvas.convert("RGB")
    d = ImageDraw.Draw(canvas)
    tag_font = fnt(14)
    tag_w = min(canvas.width - 24, max(180, int(d.textlength(label, font=tag_font)) + 18))
    d.rectangle((12, 10, 12 + tag_w, 36), fill=(228, 222, 204), outline=(90, 82, 66))
    d.text((20, 13), label, font=tag_font, fill=(45, 40, 32))
    if canvas.width > 880:
        canvas = canvas.resize((880, int(round(canvas.height * 880 / canvas.width))), Image.LANCZOS)
    return canvas


def gen_1982_deed():
    """1982 '00号土地划拨令' charred fragment on a brushed metal tray (zero textless burnt paper)."""
    rng = random.Random(19820827)
    W, H = 840, 680
    canvas = Image.new("RGB", (W, H), (30, 34, 40))
    d = ImageDraw.Draw(canvas)
    for y in range(H):
        shade = int(8 * (1 - abs(y - H * 0.45) / (H * 0.6)))
        d.line((0, y, W, y), fill=(30 + shade // 2, 34 + shade // 2, 40 + shade // 2))

    # Brushed steel evidence tray with rolled rim
    tray_box = (28, 54, W - 28, H - 34)
    tray = Image.new("RGB", (tray_box[2] - tray_box[0], tray_box[3] - tray_box[1]), (74, 78, 80))
    tpx = tray.load()
    for y in range(tray.height):
        base = 66 + int(16 * (1 - abs(y - tray.height * 0.42) / (tray.height * 0.65)))
        streak = rng.randint(-3, 3)
        for x in range(tray.width):
            n = max(-4, min(4, streak + rng.randint(-2, 2)))
            tpx[x, y] = (base + n, base + 3 + n, base + 5 + n)
    td = ImageDraw.Draw(tray)
    for _ in range(26):
        sx = rng.randint(18, tray.width - 18)
        sy = rng.randint(18, tray.height - 18)
        ln = rng.randint(20, 110)
        td.line((sx, sy, min(tray.width - 10, sx + ln), sy + rng.randint(-2, 2)), fill=(96, 100, 102), width=1)
    td.rounded_rectangle((0, 0, tray.width - 1, tray.height - 1), radius=18, outline=(118, 123, 126), width=5)
    td.rounded_rectangle((9, 9, tray.width - 10, tray.height - 10), radius=13, outline=(44, 47, 49), width=3)
    td.rounded_rectangle((13, 13, tray.width - 14, tray.height - 14), radius=11, outline=(92, 96, 98), width=1)
    canvas.paste(tray, (tray_box[0], tray_box[1]))

    # Loose ash & soot specks on tray
    for _ in range(180):
        ax = rng.randint(70, W - 70)
        ay = rng.randint(95, H - 70)
        r = rng.choice([1, 1, 2, 2, 3])
        c = rng.choice([(28, 25, 23), (42, 38, 34), (55, 50, 44), (20, 18, 17)])
        d.ellipse((ax - r, ay - r, ax + r, ay + r), fill=c)

    # Surviving paper core (unburned interior, aligned with Part 3 ev_land_order_00_web.jpg)
    pw, ph = 660, 450
    paper = make_paper(pw, ph, rgb=(234, 224, 198), seed=82, fold=False)
    pd = ImageDraw.Draw(paper)
    ink = (30, 26, 22)
    pd.text((76, 66), "1982 年龙山沿海 00 号土地划拨令", font=fnt(22), fill=ink)
    pd.line((76, 104, 492, 104), fill=(62, 54, 42), width=1)
    pd.text((66, 124), "……龙山沿海旧疗养院旧址及填海毗邻地块……", font=fnt(17), fill=(64, 54, 42))
    pd.text((62, 160), "……准予设立木雕出口厂及配套慈爱院舍……", font=fnt(17), fill=(78, 66, 50))
    # Soot-blackened handler line: surname burned away, ink code '00 号' + crimson handwritten '点灯人'
    pd.text((254, 336), "00 号", font=fnt(24, True), fill=(24, 21, 18))
    pd.text((346, 339), "点灯人", font=fnt(20, kai=True), fill=(156, 34, 28))
    pd.text((254, 376), "1982.08.27", font=fnt(14), fill=(86, 72, 54))
    # Residual square seal at top-right
    seal_layer = Image.new("RGBA", paper.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(seal_layer)
    sx0, sy0, sx1, sy1 = 490, 54, 602, 166
    sd.rectangle((sx0, sy0, sx1, sy1), outline=(166, 38, 32, 175), width=4)
    sd.rectangle((sx0 + 6, sy0 + 6, sx1 - 6, sy1 - 6), outline=(166, 38, 32, 130), width=1)
    sd.multiline_text(((sx0 + sx1) // 2, (sy0 + sy1) // 2), "龙山郡\n土地核签", font=fnt(17), fill=(166, 38, 32, 165), anchor="mm", align="center", spacing=4)
    for _ in range(420):
        px_s, py_s = rng.randint(sx0 - 2, sx1 + 2), rng.randint(sy0 - 2, sy1 + 2)
        sd.point((px_s, py_s), fill=(0, 0, 0, 0))
    paper = Image.alpha_composite(paper.convert("RGBA"), seal_layer).convert("RGB")

    def jagged_poly(inset, dy=0):
        cx, cy = pw / 2, ph / 2 + dy
        pts = []
        n = 72
        phases = [rng.uniform(0, 6.28) for _ in range(4)]
        for i in range(n):
            a = 2 * math.pi * i / n
            wob = (0.055 * math.sin(3 * a + phases[0])
                   + 0.045 * math.sin(7 * a + phases[1])
                   + 0.028 * math.sin(13 * a + phases[2])
                   + rng.uniform(-0.018, 0.018))
            rx = (pw / 2 - inset) * (0.95 + wob)
            ry = (ph / 2 - inset) * (0.94 + wob * 1.15)
            pts.append((cx + rx * math.cos(a), cy + ry * math.sin(a)))
        return pts

    def poly_mask(inset, blur, dy=0):
        m = Image.new("L", (pw + 80, ph + 80), 0)
        md = ImageDraw.Draw(m)
        md.polygon([(x + 40, y + 40) for x, y in jagged_poly(inset, dy)], fill=255)
        return m.filter(ImageFilter.GaussianBlur(blur))

    m_outer = poly_mask(-22, 1.1, dy=4)
    m_mid = poly_mask(6, 4.5, dy=18)
    m_inner = poly_mask(14, 2.4, dy=26)
    # Keep the surviving half-line header and upper-right seal crisp and fully legible
    hdr_outer = Image.new("L", m_outer.size, 0)
    ImageDraw.Draw(hdr_outer).rounded_rectangle((58, 52, 662, 196), radius=22, fill=255)
    m_outer = ImageChops.lighter(m_outer, hdr_outer.filter(ImageFilter.GaussianBlur(1.1)))
    hdr_mid = Image.new("L", m_mid.size, 0)
    ImageDraw.Draw(hdr_mid).rounded_rectangle((76, 70, 644, 180), radius=18, fill=255)
    m_mid = ImageChops.lighter(m_mid, hdr_mid.filter(ImageFilter.GaussianBlur(4)))
    hdr_inner = Image.new("L", m_inner.size, 0)
    ImageDraw.Draw(hdr_inner).rounded_rectangle((98, 94, 614, 156), radius=14, fill=255)
    m_inner = ImageChops.lighter(m_inner, hdr_inner.filter(ImageFilter.GaussianBlur(2.4)))

    # Crumbly ash pits along outer char rim
    opx = m_outer.load()
    for _ in range(900):
        ex, ey = rng.randint(20, pw + 59), rng.randint(20, ph + 59)
        if 60 < opx[ex, ey] < 250:
            r = rng.choice([1, 2, 3])
            ImageDraw.Draw(m_outer).ellipse((ex - r, ey - r, ex + r, ey + r), fill=rng.choice([0, 40, 180]))

    char_tex = Image.new("RGB", (pw + 80, ph + 80), (24, 20, 18))
    cpx = char_tex.load()
    for y in range(char_tex.height):
        for x in range(char_tex.width):
            g = rng.randint(-6, 10)
            cpx[x, y] = (max(0, 24 + g), max(0, 20 + g), max(0, 18 + g))

    # Scorched brown ring retains faint ghost of paper fibers
    brown_base = ImageChops.multiply(paper, Image.new("RGB", paper.size, (118, 78, 42)))
    brown_tex = Image.new("RGB", (pw + 80, ph + 80), (58, 34, 20))
    brown_tex.paste(brown_base, (40, 40))
    brown_tex = ImageChops.multiply(brown_tex, Image.new("RGB", brown_tex.size, (168, 132, 92)))

    paper_pad = Image.new("RGB", (pw + 80, ph + 80), (60, 36, 20))
    paper_pad.paste(paper, (40, 40))

    frag = Image.new("RGB", (pw + 80, ph + 80))
    frag.paste(char_tex, (0, 0), m_outer)
    frag.paste(brown_tex, (0, 0), m_mid)
    frag.paste(paper_pad, (0, 0), m_inner)
    frag.putalpha(m_outer)

    # Smoke-blackened halo over handler surname area (left of 点灯人)
    soot = Image.new("RGBA", frag.size, (0, 0, 0, 0))
    sot_d = ImageDraw.Draw(soot)
    sot_d.ellipse((128, 306, 258, 396), fill=(22, 17, 13, 165))
    sot_d.ellipse((210, 312, 440, 386), fill=(30, 23, 17, 55))
    soot = soot.filter(ImageFilter.GaussianBlur(11))
    soot.putalpha(ImageChops.multiply(soot.split()[3], m_inner))
    frag = Image.alpha_composite(frag.convert("RGBA"), soot)

    # Burnt hole where the handler's surname used to be
    hole = Image.new("L", frag.size, 0)
    hd = ImageDraw.Draw(hole)
    hole_pts = [
        (206 + 34 * math.cos(2 * math.pi * i / 12) + rng.randint(-7, 7),
         352 + 17 * math.sin(2 * math.pi * i / 12) + rng.randint(-5, 5))
        for i in range(12)
    ]
    hd.polygon(hole_pts, fill=235)
    hole = hole.filter(ImageFilter.GaussianBlur(1.8))
    hole_rim = hole.filter(ImageFilter.MaxFilter(9))
    rim_only = ImageChops.subtract(hole_rim, hole)
    frag.paste((28, 17, 10), (0, 0), rim_only)
    frag.putalpha(ImageChops.subtract(frag.split()[3], hole))

    angle = -1.6
    frag_rot = frag.rotate(angle, resample=Image.BICUBIC, expand=True, fillcolor=(0, 0, 0, 0))
    fx = (W - frag_rot.width) // 2
    fy = 66 + (H - 100 - frag_rot.height) // 2
    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    sh_solid = Image.new("RGBA", frag_rot.size, (0, 0, 0, 175))
    shadow.paste(sh_solid, (fx + 8, fy + 10), frag_rot.split()[3])
    shadow = shadow.filter(ImageFilter.GaussianBlur(8))
    out = Image.alpha_composite(canvas.convert("RGBA"), shadow)
    out.alpha_composite(frag_rot, (fx, fy))

    out = out.convert("RGB")
    od = ImageDraw.Draw(out)
    label = "EV-971121-D · 1982《00号土地划拨令》焦边残页"
    tag_font = fnt(14)
    tag_w = int(od.textlength(label, font=tag_font)) + 20
    od.rectangle((26, 10, 26 + tag_w, 38), fill=(230, 224, 206), outline=(88, 82, 68))
    od.text((36, 15), label, font=tag_font, fill=(36, 32, 26))
    return out


def gen_registry():
    doc = make_paper(720, 960)
    d = ImageDraw.Draw(doc)
    ink = (32, 30, 26)
    d.text((50, 40), "东海市户籍科 · 户籍更名登记抄件", font=fnt(24, True), fill=ink)
    d.text((50, 80), "东海市户籍科  居民登记  更名登记抄件", font=fnt(17), fill=(70, 62, 50))
    d.line((50, 112, 670, 112), fill=ink, width=2)
    rows = [
        ("核准字号", "东海家裁许字第 90-0412-07 号"),
        ("核准日期", "1990 年 4 月 12 日（经东海家庭法院许可）"),
        ("申请事项", "成年子女随母姓更名登记"),
        ("原登记姓名", "崔恩贞"),
        ("出生年月日", "1969 年 3 月 8 日"),
        ("变更后姓名", "郑秀妍"),
        ("原户籍地址", "东海市龙山郡工业区五海宿舍 3-12"),
        ("现户籍地址", "东海市中央区钟路里 18-4（母方户籍并入）"),
        ("随姓亲属", "生母：郑氏（户籍迁入母方）"),
        ("经办机关", "东海市户籍科  登记股  核章"),
    ]
    y = 132
    for k, v in rows:
        d.rectangle((50, y, 200, y + 52), fill=(226, 218, 196), outline=(95, 86, 68))
        d.rectangle((200, y, 670, y + 52), outline=(95, 86, 68))
        d.text((66, y + 14), k, font=fnt(18, True), fill=ink)
        draw_mixed(d, (216, y + 14), v, fnt(17), ink)
        y += 52
    d.rectangle((50, y + 22, 670, y + 118), outline=(130, 40, 36), width=2)
    d.text((66, y + 34), "〔更名事由摘要〕", font=fnt(17, True), fill=(125, 32, 28))
    draw_para(d, 66, y + 64, "申请人因家庭变故，申请随生母郑氏改姓。经东海家庭法院 1990.04.10 裁定许可，准予更名并换发居民登记证。", fnt(16), 588, fill=(70, 34, 30), lh=25)
    stamp_seal(doc, (520, 756, 650, 886), "东海市\n户籍科\n印", fnt(19, True), angle=-7, color=(165, 38, 32), seed=90)
    d.text((50, 916), "东海市户籍科  1990.04.12  核发（微缩胶片 第 90-04 卷 / 第 0112 帧）", font=fnt(14), fill=(90, 82, 68))
    return mount_on_desk(doc, "物证 G-05 · 1990 户籍更名登记抄件", tilt=-0.5)


def gen_equity():
    doc = make_paper(760, 960, (232, 235, 226))
    d = ImageDraw.Draw(doc)
    ink = (26, 30, 32)
    d.text((48, 36), "LIGHTHOUSE-HK HOLDING LTD.", font=fnt(24, True), fill=ink)
    d.text((48, 72), "1987–1996 离岸股东名册及历年分红备查表", font=fnt(18, True), fill=ink)
    d.text((48, 102), "档案编号：LHK-87-07-19  ｜  注册地：香港中环  ｜  入账起点：1987.07", font=fnt(15), fill=(70, 74, 76))
    d.line((48, 128, 712, 128), fill=ink, width=2)
    d.text((48, 144), "登记实缴本金：4.50 亿韩元（1987.02–07 分三期缴足）", font=fnt(16, True), fill=ink)
    headers = ["登记股东", "职务/签署权限", "持股比例", "实缴本金", "1988–1996 累计分红"]
    widths = [104, 200, 76, 124, 160]
    x = 48
    y = 186
    for h, w in zip(headers, widths):
        d.rectangle((x, y, x + w, y + 42), fill=(205, 214, 208), outline=(70, 80, 78))
        d.text((x + 8, y + 12), h, font=fnt(14, True), fill=ink)
        x += w
    y += 42
    rows = [
        ("徐明泽", "执行董事（经营/质押）", "60%", "2.70 亿", "18.84 亿韩元"),
        ("赵奉吉", "非执行董事（按季分红）", "25%", "1.125 亿", "7.85 亿韩元"),
        ("具泰成", "非执行董事（按季分红）", "15%", "0.675 亿", "4.71 亿韩元"),
        ("合计", "登记股东 3 名", "100%", "4.50 亿", "31.40 亿韩元"),
    ]
    for ridx, row in enumerate(rows):
        x = 48
        for val, w in zip(row, widths):
            d.rectangle((x, y, x + w, y + 52), fill=(222, 226, 218) if ridx == 3 else None, outline=(70, 80, 78))
            d.text((x + 8, y + 16), val, font=fnt(14, ridx in (0, 3)), fill=ink)
            x += w
        y += 52
    y += 28
    d.line((48, y, 712, y), fill=(100, 106, 104), width=1)
    y += 18
    draw_para(d, 48, y, "备注 1：徐明泽所持 60% 对应 LIGHTHOUSE-HK 实际经营权与离岸质押担保连带责任；赵奉吉、具泰成二人仅按季收取分红，不签署经营文件。", fnt(16), 660, lh=27)
    draw_para(d, 48, y + 96, "备注 2：1994.06.20 另拨 0.48 亿“常年法律顾问续约费”（凭证 HK-9406），不计入 1987 年原始 4.50 亿实缴本金。", fnt(16), 660, lh=27)
    stamp_seal(doc, (530, 740, 680, 880), "LIGHTHOUSE\nHK 秘印", fnt(15, True), angle=6, color=(160, 36, 30), seed=18)
    d.text((48, 916), "济世实业 18F 理事室存档 ｜ 档案号 EQ-18F-01", font=fnt(15), fill=(85, 80, 72))
    return mount_on_desk(doc, "物证 EQ-18F · 离岸股东名册", tilt=0.45)


def gen_carbon():
    doc = make_paper(860, 620, (214, 227, 240))
    d = ImageDraw.Draw(doc)
    ink = (28, 46, 74)
    d.text((44, 30), "五海工艺株式会社 · 领料单蓝色复写底联", font=fnt(21, True), fill=ink)
    d.text((44, 64), "复写纸垫拓件 ｜ 无正式单号 ｜ 1987.08.24 深夜", font=fnt(15), fill=(60, 82, 112))
    d.line((44, 94, 816, 94), fill=(70, 100, 140), width=1)
    paras = [
        "恩贞收：",
        "厂里今晚刚通知明天一早进“底舱”静修，对外说风浪大推迟船期，可我前天趁领料瞄见朴社长把大伙儿的存折和账本全锁进了里屋，门卫也已经开始收家信了，写信根本寄不出去。",
        "这张单子是我拿库房蓝复写纸偷偷垫在领料单底下拓下来的，托明早六点大铁门上链前出门买菜的杂役塞在帆布包夹层里带出龙山转交给你（千万别回信，厂里查得死）。",
        "我把厂里这两年转去东海“灯塔”那几笔大额汇款的尾号和底数，抄在咱俩留宿舍那只旧铁茶罐底的油纸下面了（罐底刻着咱俩的名字缩写和年份 CE-8305），明早一并托买菜杂役顺道捎去东海给你。妹妹，要是八月底我还没回去，你赶紧去户籍科随妈改了姓，离龙山和五海远远的，好好念书活下去。",
    ]
    y = 116
    for p in paras:
        y = draw_para(d, 48, y, p, fnt(18, kai=True), 760, fill=ink, lh=31) + 6
    d.text((496, 556), "—— 姐 恩熙（1987.08.24 深夜）", font=fnt(19, True, kai=True), fill=ink)
    for hy in (150, 310, 470):
        d.ellipse((22, hy, 32, hy + 10), fill=(70, 90, 118))
        d.ellipse((828, hy, 838, hy + 10), fill=(70, 90, 118))
    return mount_on_desk(doc, "物证 G-04 · 蓝色复写底联", tilt=-0.55)


def gen_17f_note():
    doc = make_paper(880, 620, (232, 234, 230), seed=17, fold=False)
    d = ImageDraw.Draw(doc)
    ink = (24, 28, 30)
    d.text((40, 28), "17F 灯塔会议室 · 桌面打印遗书影印件（夜班排字房技师标注）", font=fnt(20, True), fill=ink)
    paper = make_paper(472, 464, (246, 244, 236), seed=171, fold=True)
    doc.paste(paper, (48, 76))
    d.rectangle((48, 76, 520, 540), outline=(110, 114, 110), width=1)
    d.text((76, 98), "致社长及内审部诸位同仁：", font=fnt(16, True), fill=ink)
    note_lines = [
        "    本人车成勋，任职济世实业内审主任九年，",
        "承蒙公司栽培，本该尽职尽责。自前年起精神",
        "不济、夜不能寐，近来市面银根紧缩，本人核",
        "算多笔旧账屡出疏漏，已无力承担，也无颜再",
        "见社长与徐常务。",
        "    今晚 21 时 45 分独坐 17 楼灯塔会议室",
        "窗前，反复思量，决定自行了断，一切责任由",
        "本人承担，与公司经营及各位同事无关。",
        "望妥善安抚我的家人。",
    ]
    yy = 136
    for ln in note_lines:
        d.text((70, yy), ln, font=fnt(15), fill=(40, 42, 44))
        yy += 32
    d.text((220, 444), "内审主任  车成勋  绝笔", font=fnt(15), fill=(55, 58, 60))
    d.text((220, 470), "1997 年 11 月 21 日夜", font=fnt(14), fill=(72, 75, 78))
    # Toner scratch 28mm from right edge
    d.line((478, 80, 478, 536), fill=(90, 92, 92), width=2)
    d.line((480, 80, 480, 536), fill=(150, 152, 150), width=1)
    d.rectangle((548, 76, 836, 540), fill=(30, 36, 40), outline=(100, 108, 112))
    d.text((564, 92), "〔报社排字房技师标注〕", font=fnt(17, True), fill=(232, 214, 150))
    notes = [
        "① 页右 28mm 贯穿碳粉细划痕：",
        "   吻合 18F-SEC-PRN01",
        "   HP LaserJet 4M Plus 老化硒鼓。",
        "",
        "② 600dpi 激光字体排版整齐，",
        "   14F 内审部仅针式与佳能旧机，",
        "   不可能打出此页。",
        "",
        "③ 全文无亲笔签名，未提妻儿；",
        "   具体打印队列时间未附卷，",
        "   待进内网进一步核对。",
    ]
    yy = 126
    for ln in notes:
        d.text((564, yy), ln, font=fnt(14), fill=(206, 216, 220))
        yy += 30
    d.text((48, 566), "17F 桌面检获物证影印件 ｜ 编号 EV-971121-A（报社夜班技术复核）", font=fnt(14), fill=(80, 84, 86))
    return doc


def gen_1985_slips():
    """1985-1987 shredded & reconstructed bank deposit slips + blue carbon stub (amounts torn away, zero ledger spoiler)."""
    rng = random.Random(19851118)
    W, H = 880, 640
    canvas = Image.new("RGB", (W, H), (54, 42, 31))
    px = canvas.load()
    for y in range(H):
        grain = int(6 * math.sin(y * 0.17) + rng.randint(-3, 3))
        for x in range(W):
            vig = int(-16 * (((x - W / 2) / (W / 2)) ** 2 + ((y - H / 2) / (H / 2)) ** 2) * 0.5)
            px[x, y] = (max(18, min(95, 58 + grain + vig)), max(14, min(78, 44 + grain + vig)), max(10, min(62, 32 + grain + vig)))

    def make_slip(w, h, rgb, title, ref_no, dt, payee, memo, stamp_txt, seed, tear_right=True, blue_holes=False):
        im = make_paper(w, h, rgb=rgb, seed=seed, fold=True)
        d = ImageDraw.Draw(im)
        ink = (26, 44, 72) if blue_holes else (36, 30, 24)
        sub = (58, 78, 108) if blue_holes else (84, 74, 58)
        d.rectangle((22, 18, w - 22, h - 18), outline=sub, width=1)
        d.text((38, 28), title, font=fnt(19, True), fill=ink)
        d.text((38, 56), f"凭证号：{ref_no}   ｜   日期：{dt}", font=fnt(14), fill=sub)
        d.line((36, 80, w - 36, 80), fill=ink, width=2)
        rows = [
            ("付款账号", "东海商业银行  匿名过渡户 ****-7749"),
            ("收款单位", payee),
            ("款项用途", memo),
            ("入账附言", "灯塔"),
            ("实付金额", "KRW"),
        ]
        y = 92
        for k, v in rows:
            d.rectangle((36, y, 134, y + 40), fill=(rgb[0] - 12, rgb[1] - 10, rgb[2] - 8), outline=sub)
            d.rectangle((134, y, w - 36, y + 40), outline=sub)
            d.text((46, y + 11), k, font=fnt(14, True), fill=ink)
            d.text((146, y + 11), v, font=fnt(14), fill=ink)
            y += 40
        d.text((38, h - 42), "东海商业银行  营业部转讫联（第一联）", font=fnt(12), fill=sub)
        if stamp_txt:
            stamp_seal(im, (w - 228, h - 156, w - 112, h - 40), stamp_txt, fnt(14, True), angle=-10, color=(166, 38, 32), seed=seed)
        if blue_holes:
            for hy in range(34, h - 24, 34):
                d.ellipse((7, hy, 17, hy + 10), fill=(52, 42, 32))
                d.ellipse((w - 17, hy, w - 7, hy + 10), fill=(52, 42, 32))
        rgba = im.convert("RGBA")
        if tear_right:
            mask = Image.new("L", (w, h), 255)
            md = ImageDraw.Draw(mask)
            # Authentic jagged diagonal tear cutting cleanly across the right-hand amount value box
            tear_pts = [(202, h), (214, h - 18), (222, h - 34), (242, h - 54),
                        (268, h - 72), (312, h - 92), (366, h - 108), (430, h - 124), (w, h - 138), (w, h)]
            md.polygon(tear_pts, fill=0)
            rgba.putalpha(mask)
        return rgba

    s_blue = make_slip(
        520, 350, (212, 226, 240),
        "东海商业银行 · 蓝色复写存根（代收联）",
        "BW-8602 / BW-8603", "1986-03 / 1986-09",
        "韩兴建材代收户 / 东海设备租赁社",
        "龙山南港防波堤二期预制及护岸续期保证金",
        None, seed=8602, tear_right=True, blue_holes=True
    )
    s_top = make_slip(
        530, 360, (238, 229, 206),
        "东海商业银行 · 对公转账回单",
        "BW-8501", "1985-11-18",
        "东海海工服务社",
        "龙山南港一期疏浚防波堤工程履约保证金",
        "东海商业\n银行转讫", seed=8501, tear_right=True, blue_holes=False
    )
    s_bot = make_slip(
        490, 338, (234, 224, 198),
        "东海商业银行 · 业务委托回单",
        "BW-8704 / BW-8705 / BW-8706", "1987-02 — 07",
        "东海法政咨询所 / 龙山港务顾问社",
        "南港法务、市政管线及通航清算保证金",
        "东海商业\n核算备查", seed=8704, tear_right=True, blue_holes=False
    )

    out = canvas.convert("RGBA")
    for slip, angle, pos in ((s_blue, 4.2, (326, 46)), (s_bot, -3.5, (280, 278)), (s_top, -1.8, (36, 98))):
        rot = slip.rotate(angle, resample=Image.BICUBIC, expand=True, fillcolor=(0, 0, 0, 0))
        sh = Image.new("RGBA", out.size, (0, 0, 0, 0))
        sh.paste(Image.new("RGBA", rot.size, (0, 0, 0, 150)), (pos[0] + 6, pos[1] + 8), rot.split()[3])
        sh = sh.filter(ImageFilter.GaussianBlur(7))
        out = Image.alpha_composite(out, sh)
        out.alpha_composite(rot, pos)

    out = out.convert("RGB")
    od = ImageDraw.Draw(out)
    label = "物证 ATT-01 · 1985–1987 防波堤保证金残联（#12M-04）"
    tag_font = fnt(14)
    tag_w = int(od.textlength(label, font=tag_font)) + 20
    od.rectangle((14, 12, 14 + tag_w, 38), fill=(230, 224, 206), outline=(88, 82, 68))
    od.text((24, 16), label, font=tag_font, fill=(36, 32, 26))
    return out


def build_images():
    for old, new in RENAME_MAP.items():
        old_p = IMG_DIR / old
        new_p = IMG_DIR / new
        if old_p.exists():
            im = Image.open(old_p).convert("RGB")
            if im.width > 880:
                im = im.resize((880, int(round(im.height * 880 / im.width))), Image.LANCZOS)
            im.save(new_p, quality=86, optimize=True)
            old_p.unlink()
    gen_registry().save(IMG_DIR / "ev_1990_registry_web.jpg", quality=87, optimize=True)
    gen_equity().save(IMG_DIR / "ev_1987_equity_fax_web.jpg", quality=87, optimize=True)
    gen_carbon().save(IMG_DIR / "ev_1987_carbon_letter_web.jpg", quality=87, optimize=True)
    gen_17f_note().save(IMG_DIR / "ev_17f_note_evidence_web.jpg", quality=87, optimize=True)
    gen_1982_deed().save(IMG_DIR / "ev_1982_land_deed_web.jpg", quality=88, optimize=True)
    gen_1985_slips().save(IMG_DIR / "ev_1985_slips_web.jpg", quality=87, optimize=True)
    for p in sorted(IMG_DIR.glob("*.jpg")):
        with Image.open(p) as im:
            if im.width > 880:
                resized = im.convert("RGB").resize((880, int(round(im.height * 880 / im.width))), Image.LANCZOS)
                resized.save(p, quality=87, optimize=True)
                print(f"Normalized width <= 880px: {p.name}")



if __name__ == "__main__":
    build_images()
