"""Build a Qiandao-compliant multi-file static release zip for Part 2 (济世大厦).

Run ONLY when a release package is explicitly requested by Bobby:
- Output: <project_dir>/jishidasha-qiandao-v<version>.zip
- Multi-file layout: index.html at zip root + 海报_竖.jpeg + css/ + js/ + assets/ (NO single-file Base64 bundle)
- Forward-slash paths, DEFLATE level 9, no docs/qa/tools/.md/.txt/.py
- Extracts to a temp dir and runs the official selfcheck.py
"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import os
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SLUG = "jishidasha"
VERSION = "3.8.0"
OUT = ROOT / f"{SLUG}-qiandao-v{VERSION}.zip"
SELFCHECK = Path(r"D:\Desktop\千岛提交指南-开发者版\千岛提交指南-开发者版\selfcheck.py")
RUNTIME_FILES = ["index.html", "海报_竖.jpeg"]
RUNTIME_DIRS = ["css", "js", "assets"]


def build():
    if OUT.exists():
        OUT.unlink()
    with ZipFile(OUT, "w", ZIP_DEFLATED, compresslevel=9) as z:
        for rel in RUNTIME_FILES:
            z.write(ROOT / rel, rel)
        for folder in RUNTIME_DIRS:
            for dirpath, _, files in os.walk(ROOT / folder):
                for f in sorted(files):
                    full = Path(dirpath) / f
                    arc = full.relative_to(ROOT).as_posix()
                    z.write(full, arc)
    print(f"Built: {OUT} ({OUT.stat().st_size:,} bytes)")


def verify():
    with tempfile.TemporaryDirectory(prefix="qiandao_jishi_verify_") as tmp:
        with ZipFile(OUT) as z:
            names = z.namelist()
            assert "index.html" in names, "index.html must be at zip root"
            assert "css/style.css" in names and "js/01-constants-data.js" in names and "js/10-boot.js" in names, "Multi-file css/js modules must be present"
            assert all("\\" not in n for n in names), "Backslash in zip entry"
            assert not any(n.endswith((".md", ".txt", ".py", ".pyc")) for n in names), "Doc/script leaked"
            z.extractall(tmp)
        if SELFCHECK.is_file():
            env = {**os.environ, "PYTHONIOENCODING": "utf-8"}
            res = subprocess.run([sys.executable, str(SELFCHECK), tmp], capture_output=True, text=True, encoding="utf-8", env=env)
            print(res.stdout)
            if res.stderr:
                print(res.stderr, file=sys.stderr)
            must_fix = [line.strip() for line in res.stdout.splitlines() if line.strip().startswith("[必须处理]")]
            if res.returncode != 0 or must_fix:
                raise SystemExit(f"selfcheck.py reported [必须处理] items or exited {res.returncode}: {must_fix}")
            print("Official selfcheck.py: 0 [必须处理] items.")
        else:
            print("selfcheck.py not found, skipped official check")


if __name__ == "__main__":
    build()
    verify()
