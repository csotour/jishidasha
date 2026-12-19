"""Build a Qiandao-compliant single-file release zip for Part 2 (济世大厦 v3.3).

Run ONLY when a release package is explicitly requested:
1. Runs tools/static_check.js to verify index.html is in sync with src/ and assets/.
2. Packages ONLY index.html at the zip root as jishidasha-qiandao-v3.4.0.zip in this project dir.
3. Extracts to a temp dir and runs the official selfcheck.py (PYTHONIOENCODING=utf-8).
"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
STATIC_CHECK = ROOT / "tools" / "static_check.js"
OUT = ROOT / "jishidasha-qiandao-v3.4.0.zip"
SELFCHECK = Path(r"D:\Desktop\千岛提交指南-开发者版\千岛提交指南-开发者版\selfcheck.py")


def build():
    node = shutil.which("node")
    if node and STATIC_CHECK.is_file():
        subprocess.run([node, str(STATIC_CHECK)], check=True, stdout=subprocess.DEVNULL)
    with tempfile.TemporaryDirectory(prefix="jishi_single_") as tmp:
        single = Path(tmp) / "index.html"
        shutil.copyfile(ROOT / "index.html", single)
        if OUT.exists():
            OUT.unlink()
        with ZipFile(OUT, "w", ZIP_DEFLATED, compresslevel=9) as z:
            z.write(single, "index.html")
    print(f"Built: {OUT} ({OUT.stat().st_size:,} bytes)")


def verify():
    with tempfile.TemporaryDirectory(prefix="qiandao_jishi_verify_") as tmp:
        with ZipFile(OUT) as z:
            names = z.namelist()
            assert names == ["index.html"], f"Zip must contain ONLY root index.html, got: {names}"
            assert all("\\" not in n for n in names), "Backslash in zip entry"
            z.extractall(tmp)

        if not SELFCHECK.is_file():
            raise FileNotFoundError(f"Official selfcheck.py not found: {SELFCHECK}")

        env = {**os.environ, "PYTHONIOENCODING": "utf-8"}
        res = subprocess.run(
            [sys.executable, str(SELFCHECK), tmp],
            capture_output=True,
            text=True,
            encoding="utf-8",
            env=env,
        )
        print(res.stdout)
        if res.stderr:
            print(res.stderr, file=sys.stderr)
        must_fix = [line.strip() for line in res.stdout.splitlines() if line.strip().startswith("[必须处理]")]
        if res.returncode != 0 or must_fix:
            raise SystemExit(f"selfcheck.py reported [必须处理] items or exited non-zero ({res.returncode}): {must_fix}")
        print("Official selfcheck.py: 0 [必须处理] items.")


if __name__ == "__main__":
    build()
    verify()
