"""Subset open-license CJK/mono fonts into compact WOFF2 files for this Part.

Usage:
  python tools/build_fonts.py            # Preview sizes into tools/fonts_out/ (no game files changed)
  python tools/build_fonts.py --install  # Write into assets/fonts/ + charset.txt + font-face.css
  python tools/build_fonts.py --install --common
                                         # Also include all 3,755 GB2312 Level-1 common chars (~1.3 MB)
                                         # so frequent script edits rarely need a rebuild; run without
                                         # --common before final release to slim back down (~470-535 KB).
  python tools/build_fonts.py --install --if-installed
                                         # Used by build_release.py / static_check.js: no-op if fonts
                                         # were never installed; otherwise auto-refresh after text edits.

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
COMMON = "--common" in sys.argv
IF_INSTALLED = "--if-installed" in sys.argv
OUT_DIR = ROOT / ("assets/fonts" if INSTALL else "tools/fonts_out")
FONT_DROP = ROOT / "tools/fonts"
WIN_FONTS = Path(r"C:\Windows\Fonts")
USER_FONTS = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft/Windows/Fonts"

KEEP_SYMBOLS = "—…·①②③④⑤⑥⑦⑧⑨⑩✓✗●○■□▲►▶◀↔⇄⚖℃±≥≤×"


def gb2312_level1() -> set:
    chars = set()
    for b1 in range(0xB0, 0xD8):
        for b2 in range(0xA1, 0xFF):
            try:
                chars.add(bytes([b1, b2]).decode("gb2312"))
            except UnicodeDecodeError:
                pass
    return chars


def collect_runtime_chars() -> str:
    if PART == "wuhai":
        files = [ROOT / "index.html"] + sorted((ROOT / "js").glob("*.js")) + sorted((ROOT / "css").glob("*.css"))
    elif PART == "jishi":
        files = [ROOT / "index.html"] + sorted((ROOT / "js").glob("*.js")) + sorted((ROOT / "css").glob("*.css"))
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
    if COMMON:
        chars |= gb2312_level1()
    return "".join(sorted(chars))


def first_existing(candidates):
    for p in candidates:
        if p and p.is_file():
            return p
    return None


def make_subset(src: Path, dst: Path, *, text: str = None, unicodes=None):
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["kern", "liga", "ccmp"]
    opts.drop_tables += ["DSIG", "GPOS"]
    opts.hinting = False
    opts.desubroutinize = True
    font = subset.load_font(str(src), opts)
    sub = subset.Subsetter(opts)
    if unicodes is not None:
        sub.populate(unicodes=unicodes)
    else:
        sub.populate(text=text)
    sub.subset(font)
    subset.save_font(font, str(dst), opts)


def main():
    installed_marker = ROOT / "assets/fonts/serif.woff2"
    if IF_INSTALLED and not installed_marker.is_file():
        return  # Fonts not installed for this part yet; nothing to refresh.

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    chars = collect_runtime_chars()
    (OUT_DIR / "charset.txt").write_text(chars, encoding="utf-8")
    cjk_cnt = sum(1 for c in chars if ord(c) >= 0x2E80)
    mode = "common+game" if COMMON else "exact-game"
    print(f"[{PART}] runtime charset ({mode}): {len(chars)} chars (CJK={cjk_cnt}) -> {'INSTALL' if INSTALL else 'PREVIEW'}: {OUT_DIR}")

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
        make_subset(mono_src, dst, unicodes=list(range(0x20, 0x7F)))
        print(f"  mono.woff2  : {dst.stat().st_size / 1024:.1f} KB  ({mono_src.name})")
        faces.append('@font-face { font-family: "DHA-Mono"; src: url("../assets/fonts/mono.woff2") format("woff2"); font-weight: 400 700; font-style: normal; font-display: swap; }')
    else:
        print("  [SKIP] Ubuntu Mono not found (optional).")

    css_path = OUT_DIR / "font-face.css"
    css_path.write_text("\n".join(faces) + "\n", encoding="utf-8")
    print(f"  @font-face snippet written to {css_path}")


if __name__ == "__main__":
    main()
