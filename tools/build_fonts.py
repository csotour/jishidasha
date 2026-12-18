"""Subset open-license CJK/mono fonts into compact WOFF2 files for this Part.

Usage:
  python tools/build_fonts.py            # Preview sizes into tools/fonts_out/ (no game files changed)
  python tools/build_fonts.py --install  # Write into assets/fonts/ + emit font-face.css snippet

Optional: drop LXGWWenKai-Regular.ttf (SIL OFL 1.1, https://github.com/lxgw/LxgwWenKai/releases)
into tools/fonts/ to also generate the handwritten Kai-style WOFF2 (hand.woff2).
Requires: pip install fonttools brotli
"""
from pathlib import Path
import os
import sys

try:
    from fontTools import subset
except ImportError:
    sys.exit("Missing fonttools. Run: pip install fonttools brotli")

ROOT = Path(__file__).resolve().parents[1]
PART = ROOT.name
INSTALL = "--install" in sys.argv
OUT_DIR = ROOT / ("assets/fonts" if INSTALL else "tools/fonts_out")
FONT_DROP = ROOT / "tools/fonts"
WIN_FONTS = Path(r"C:\Windows\Fonts")
USER_FONTS = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft/Windows/Fonts"

KEEP_SYMBOLS = "—…·①②③④⑤⑥⑦⑧⑨⑩✓✗●○■□▲►▶◀↔⇄⚖℃±≥≤×"


def collect_runtime_chars() -> str:
    if PART == "wuhai":
        files = [ROOT / "index.html"] + sorted((ROOT / "js").glob("*.js")) + sorted((ROOT / "css").glob("*.css"))
    elif PART == "jishi":
        files = [ROOT / "src/jise_net_act1_unpacked.html"]
    elif PART == "guihai":
        files = [ROOT / "index.html"] + [p for p in sorted((ROOT / "js").glob("*.js")) if "audio-data" not in p.name] + sorted((ROOT / "css").glob("*.css"))
    else:
        sys.exit(f"Unknown part directory: {ROOT}")
    chars = {chr(c) for c in range(0x20, 0x7F)}
    for p in files:
        txt = p.read_text(encoding="utf-8", errors="ignore")
        for ch in txt:
            o = ord(ch)
            if (0x3000 <= o <= 0x303F) or (0x3400 <= o <= 0x9FFF) or (0xFF00 <= o <= 0xFFEF) or ch in KEEP_SYMBOLS:
                chars.add(ch)
    return "".join(sorted(chars))


def first_existing(candidates):
    for p in candidates:
        if p and p.is_file():
            return p
    return None


def make_subset(src: Path, dst: Path, *, text: str = None, unicodes: str = None):
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["kern", "liga", "ccmp"]
    opts.drop_tables += ["DSIG", "GPOS"]
    opts.hinting = False
    opts.desubroutinize = True
    font = subset.load_font(str(src), opts)
    sub = subset.Subsetter(opts)
    if unicodes:
        sub.populate(unicodes=list(range(0x20, 0x7F)))
    else:
        sub.populate(text=text)
    sub.subset(font)
    subset.save_font(font, str(dst), opts)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    chars = collect_runtime_chars()
    (OUT_DIR / "charset.txt").write_text(chars, encoding="utf-8")
    cjk_cnt = sum(1 for c in chars if ord(c) >= 0x2E80)
    print(f"[{PART}] runtime charset: {len(chars)} chars (CJK={cjk_cnt}) -> {'INSTALL' if INSTALL else 'PREVIEW'}: {OUT_DIR}")

    serif_src = first_existing([
        FONT_DROP / "NotoSerifSC-VF.ttf", FONT_DROP / "NotoSerifSC-Regular.otf",
        WIN_FONTS / "NotoSerifSC-VF.ttf", WIN_FONTS / "NotoSerifCJK-Regular.ttc",
    ])
    hand_src = first_existing([
        FONT_DROP / "LXGWWenKai-Regular.ttf", FONT_DROP / "LXGWWenKai-Regular.otf",
        USER_FONTS / "LXGWWenKai-Regular.ttf", Path(r"C:\Windows\Fonts\LXGWWenKai-Regular.ttf"),
    ])
    mono_src = first_existing([
        FONT_DROP / "UbuntuMono[wght].ttf", FONT_DROP / "UbuntuMono-Regular.ttf",
        USER_FONTS / "UbuntuMono[wght].ttf", Path(r"C:\Windows\Fonts\UbuntuMono-Regular.ttf"),
    ])

    faces = []
    if serif_src:
        dst = OUT_DIR / "serif.woff2"
        make_subset(serif_src, dst, text=chars)
        print(f"  serif.woff2 : {dst.stat().st_size / 1024:.1f} KB  ({serif_src.name})")
        faces.append('@font-face { font-family: "DHA-Serif"; src: url("../assets/fonts/serif.woff2") format("woff2"); font-weight: 400 700; font-style: normal; font-display: swap; }')
    else:
        print("  [SKIP] Noto Serif SC not found; place NotoSerifSC-VF.ttf in tools/fonts/")

    if hand_src:
        dst = OUT_DIR / "hand.woff2"
        make_subset(hand_src, dst, text=chars)
        print(f"  hand.woff2  : {dst.stat().st_size / 1024:.1f} KB  ({hand_src.name})")
        faces.append('@font-face { font-family: "DHA-Hand"; src: url("../assets/fonts/hand.woff2") format("woff2"); font-weight: 400; font-style: normal; font-display: swap; }')
    else:
        print("  [SKIP] LXGW WenKai not found (optional). Download SIL-OFL LXGWWenKai-Regular.ttf from")
        print("         https://github.com/lxgw/LxgwWenKai/releases and drop it into tools/fonts/")

    if mono_src:
        dst = OUT_DIR / "mono.woff2"
        make_subset(mono_src, dst, unicodes="0020-007E")
        print(f"  mono.woff2  : {dst.stat().st_size / 1024:.1f} KB  ({mono_src.name})")
        faces.append('@font-face { font-family: "DHA-Mono"; src: url("../assets/fonts/mono.woff2") format("woff2"); font-weight: 400 700; font-style: normal; font-display: swap; }')
    else:
        print("  [SKIP] Ubuntu Mono not found (optional).")

    css_path = OUT_DIR / "font-face.css"
    css_path.write_text("\n".join(faces) + "\n", encoding="utf-8")
    print(f"  @font-face snippet written to {css_path}")


if __name__ == "__main__":
    main()
